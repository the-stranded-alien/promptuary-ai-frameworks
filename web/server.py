"""The course website: pages, live case updates, and the switch that cuts the power."""

import asyncio
import json
import os
import re
import signal
import subprocess
import sys
import time
from contextlib import asynccontextmanager
from importlib.metadata import version
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, PlainTextResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from pydantic import BaseModel, Field

from agency import office, store
from agency.domain import APPLICANTS, Applicant, Case, Settings
from agency.registry import ARCHITECTURES
from web.history import read_history

ROOT = Path(__file__).resolve().parent.parent
STATIC = ROOT / "web" / "static"
SNIPPETS = ROOT / "snippets"
BOOT = uuid4().hex
LOCAL_HOSTS = ("localhost", "127.0.0.1", "::1", "testserver")
WATCHED = {".html", ".css", ".js", ".py"}


class OfficeSupervisor:
    """Starts and kills exactly one child process: our own office."""

    def __init__(self) -> None:
        self.process: subprocess.Popen | None = None

    @property
    def alive(self) -> bool:
        return self.process is not None and self.process.poll() is None

    def open(self) -> None:
        if not self.alive:
            self.process = subprocess.Popen(
                [sys.executable, "-m", "agency.office"], cwd=ROOT, env={**os.environ, "PYTHONUNBUFFERED": "1"}
            )

    def cut_power(self) -> None:
        if self.alive:
            self.process.send_signal(signal.SIGKILL)  # no goodbye, no cleanup: a real crash
            self.process.wait()
        note_lost_cases()

    def state(self) -> dict:
        return {"alive": self.alive, "pid": self.process.pid if self.process else None}


def note_lost_cases() -> None:
    """Cases held only in memory died with the process. Temporal cases did not."""
    store.drop_waiting_jobs()
    for row in store.cases_with_status("working", "waiting"):
        kind = ARCHITECTURES[row["arch"]].kind if row["arch"] in ARCHITECTURES else "script"
        if kind == "script" or (kind == "graph" and row["status"] == "working"):
            store.update_case(row["id"], status="lost")


the_office = OfficeSupervisor()
temporal = {"client": None}


async def keep_temporal_connected() -> None:
    while True:
        if temporal["client"] is None:
            try:
                temporal["client"] = await office.connect()
            except RuntimeError:
                pass
        await asyncio.sleep(2)


async def watch_office() -> None:
    """Notice when the office dies by itself, for example in the crash-after-shipping demo."""
    was_alive = False
    while True:
        if was_alive and not the_office.alive:
            note_lost_cases()
        was_alive = the_office.alive
        await asyncio.sleep(0.2)


@asynccontextmanager
async def lifespan(_: FastAPI):
    store.setup()
    note_lost_cases()
    the_office.open()
    tasks = [asyncio.create_task(keep_temporal_connected()), asyncio.create_task(watch_office())]
    yield
    for task in tasks:
        task.cancel()
    if the_office.alive:
        the_office.process.terminate()
        the_office.process.wait()


app = FastAPI(title="Promptuary AI Frameworks", lifespan=lifespan)


def allowed_origin(origin: str, host: str) -> bool:
    """This page itself, other pages on this computer, and sites named with ./backend --allow."""
    site = urlsplit(origin)
    return (
        site.netloc == host
        or (site.scheme in ("http", "https") and site.hostname in LOCAL_HOSTS)
        or origin in os.environ.get("AGENCY_ALLOW", "").split()
    )


@app.middleware("http")
async def only_trusted_sites(request: Request, call_next):
    """This server can start and kill processes, so ignore requests sent by unknown websites."""
    host = request.headers.get("host", "")
    origin = request.headers.get("origin")
    if urlsplit(f"//{host}").hostname not in LOCAL_HOSTS or (origin and not allowed_origin(origin, host)):
        return PlainTextResponse(f"Not allowed. Start the backend with --allow {origin or 'your site'}", status_code=403)
    if request.method == "OPTIONS" and origin:
        response = Response(status_code=204)
        response.headers["Access-Control-Allow-Methods"] = "GET, POST"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        response.headers["Access-Control-Allow-Private-Network"] = "true"  # a public page calling your computer
    else:
        response = await call_next(request)
    if origin:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
    response.headers["Cache-Control"] = "no-store"  # edits must show up straight away
    return response


# --- cases ---------------------------------------------------------------------------------


class NewCase(BaseModel):
    arch: str
    applicant: str = "greta"
    custom: Applicant | None = None
    settings: Settings = Field(default_factory=Settings)


class Decision(BaseModel):
    approved: bool


class Rewind(BaseModel):
    checkpoint_id: str


def find_case(case_id: str) -> dict:
    record = store.get_case(case_id)
    if record is None:
        raise HTTPException(404, "No such case")
    return record


def need_temporal():
    if temporal["client"] is None:
        raise HTTPException(503, "Temporal is not running yet. Start it with: docker compose up -d")
    return temporal["client"]


@app.post("/api/cases")
async def open_case(new: NewCase) -> dict:
    arch = ARCHITECTURES.get(new.arch)
    applicant = new.custom or APPLICANTS.get(new.applicant)
    if arch is None or applicant is None:
        raise HTTPException(404, "Unknown architecture or applicant")
    case = Case(id=f"{arch.id}-{applicant.id}-{uuid4().hex[:6]}", applicant=applicant, settings=new.settings)
    client = need_temporal() if arch.kind == "temporal" else None
    store.create_case(case.id, arch.id, case.model_dump())
    if client:
        workflow = getattr(arch.load(), arch.workflow)
        await client.start_workflow(workflow.run, case, id=case.id, task_queue=office.TASK_QUEUE)
    else:
        store.add_job(case.id, "start")
    return {"id": case.id}


@app.post("/api/cases/{case_id}/decision")
async def boss_decides(case_id: str, decision: Decision) -> dict:
    record = find_case(case_id)
    if record["status"] != "waiting":
        raise HTTPException(409, "The boss has not been asked, or has already answered")
    kind = ARCHITECTURES[record["arch"]].kind
    if kind == "temporal":
        await need_temporal().get_workflow_handle(case_id).signal("boss_decides", decision.approved)
    store.update_case(case_id, decision=int(decision.approved), status="working")
    word = "yes" if decision.approved else "no"
    store.trace(case_id, "you", "decision", f"The boss said {word}", stage="ask_boss")
    if kind == "graph":
        store.add_job(case_id, "answer", approved=decision.approved)
    return {"ok": True}


@app.post("/api/cases/{case_id}/reopen")
async def reopen(case_id: str) -> dict:
    record = find_case(case_id)
    if record["status"] not in ("lost", "failed"):
        raise HTTPException(409, "This case is not lost")
    # If the boss answered but the graph died before using the answer, hand it over again.
    arch = ARCHITECTURES[record["arch"]]
    waiting_for_answer = False
    if arch.kind == "graph":
        snapshots = await checkpoints(case_id, arch)
        waiting_for_answer = bool(snapshots) and snapshots[0]["next"] == ["boss_decision"]
    store.update_case(case_id, status="working", error=None)
    store.trace(case_id, "you", "reopen", "You asked the office to pick the case up again")
    if waiting_for_answer and record["decision"] is not None:
        store.add_job(case_id, "answer", approved=bool(record["decision"]))
    else:
        store.add_job(case_id, "reopen" if arch.kind == "graph" else "start")
    return {"ok": True}


@app.post("/api/cases/{case_id}/rewind")
async def rewind(case_id: str, where: Rewind) -> dict:
    record = find_case(case_id)
    if ARCHITECTURES[record["arch"]].kind != "graph" or record["status"] not in ("done", "waiting"):
        raise HTTPException(409, "Only a finished or waiting LangGraph case can be rewound")
    store.update_case(case_id, status="working", decision=None, outcome=None)
    store.trace(case_id, "you", "rewind", "You rewound the case to an earlier checkpoint")
    store.add_job(case_id, "rewind", checkpoint_id=where.checkpoint_id)
    return {"ok": True}


async def checkpoints(case_id: str, arch) -> list[dict]:
    async with AsyncSqliteSaver.from_conn_string(str(store.CHECKPOINTS)) as saver:
        graph = arch.load().build_graph().compile(checkpointer=saver)
        return [
            {
                "id": s.config["configurable"]["checkpoint_id"],
                "next": list(s.next),
                "step": (s.metadata or {}).get("step"),
                "state": {k: v for k, v in s.values.items() if k in ("look", "form", "approved", "outcome")},
            }
            async for s in graph.aget_state_history({"configurable": {"thread_id": case_id}})
        ]


async def snapshot(case_id: str) -> dict:
    record = store.get_case(case_id)
    arch = ARCHITECTURES[record["arch"]]
    view = {
        "office": the_office.state(),
        "trace": store.read_trace(case_id),
        "shipments": store.shipments(case_id),
        "checkpoints": await checkpoints(case_id, arch) if arch.kind == "graph" else [],
        "history": None,
    }
    if arch.kind == "temporal" and temporal["client"]:
        view["history"] = await read_history(temporal["client"], case_id)
        ended = view["history"]["status"]
        if ended == "COMPLETED" and record["status"] != "done":
            store.update_case(case_id, status="done", outcome=view["history"]["result"])
        elif ended in ("FAILED", "TERMINATED", "TIMED_OUT", "CANCELED") and record["status"] != "failed":
            store.update_case(case_id, status="failed", error=view["history"]["failure"] or ended)
    view["case"] = store.get_case(case_id)
    return view


def sse(data) -> str:
    return f"data: {json.dumps(data, default=str)}\n\n"


@app.get("/api/cases/{case_id}/live")
async def live_case(case_id: str) -> StreamingResponse:
    find_case(case_id)

    async def stream():
        previous = None
        while True:
            message = sse(await snapshot(case_id))
            if message != previous:
                previous = message
                yield message
            await asyncio.sleep(0.25)

    return StreamingResponse(stream(), media_type="text/event-stream")


# --- the office ----------------------------------------------------------------------------


@app.post("/api/office/{action}")
async def office_switch(action: str) -> dict:
    if action == "off":
        for row in store.cases_with_status("working", "waiting"):
            store.trace(row["id"], "office", "crash", "You cut the power")
        the_office.cut_power()
    elif action == "on":
        the_office.open()
        for row in store.cases_with_status("working", "waiting", "lost"):
            store.trace(row["id"], "office", "power_on", f"The office opened again as process {the_office.process.pid}")
    else:
        raise HTTPException(404)
    return the_office.state()


# --- course content ------------------------------------------------------------------------


@app.get("/data/course.json")  # the same address as the file in the published site
@app.get("/api/course")
def course() -> dict:
    return {
        "versions": {name: version(name) for name in ("pydantic-ai", "pydantic-ai-harness", "langchain", "langgraph", "temporalio")},
        "applicants": [a.model_dump() for a in APPLICANTS.values()],
        "architectures": [
            {
                "id": a.id,
                "title": a.title,
                "kind": a.kind,
                "frameworks": a.frameworks,
                "code": [{"path": p, "source": (ROOT / p).read_text()} for p in a.code],
            }
            for a in ARCHITECTURES.values()
        ],
    }


def snippet_path(name: str) -> Path:
    path = SNIPPETS / f"{name}.py"
    if not re.fullmatch(r"[a-z0-9_]+", name) or not path.is_file():
        raise HTTPException(404, "No such example")
    return path


@app.get("/data/snippets.json")
def snippets() -> dict:
    return {p.stem: {"path": f"snippets/{p.name}", "source": p.read_text()} for p in sorted(SNIPPETS.glob("*.py"))}


@app.get("/api/snippets/{name}")
async def snippet(name: str) -> dict:
    path = snippet_path(name)
    return {"path": f"snippets/{name}.py", "source": path.read_text()}


@app.post("/api/snippets/{name}/run")
async def run_snippet(name: str) -> dict:
    path = snippet_path(name)
    started = time.monotonic()
    process = await asyncio.create_subprocess_exec(
        sys.executable, str(path), cwd=ROOT, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
        env={**os.environ, "PYTHONPATH": str(ROOT), "PYDANTIC_AI_NO_BANNER": "1"},
    )
    try:
        output, _ = await asyncio.wait_for(process.communicate(), 40)
    except TimeoutError:
        process.kill()
        output = b"Stopped after 40 seconds."
    return {
        "output": output.decode(errors="replace").strip(),
        "ok": process.returncode == 0,
        "seconds": round(time.monotonic() - started, 1),
    }


# --- live reload ---------------------------------------------------------------------------


def newest_change() -> float:
    files = [p for folder in (STATIC, SNIPPETS) for p in folder.rglob("*") if p.suffix in WATCHED]
    return max((p.stat().st_mtime for p in files), default=0)


def live_state() -> dict:
    return {
        "version": f"{BOOT}-{newest_change()}",
        "office": the_office.state(),
        "temporal": temporal["client"] is not None,
    }


@app.get("/api/state")
async def state() -> dict:
    return {k: v for k, v in live_state().items() if k != "version"}


@app.get("/api/live")
async def live() -> StreamingResponse:
    """Tells the page about the office, Temporal, and any file you just saved."""

    async def stream():
        previous = None
        while True:
            state = live_state()
            if state != previous:
                previous = state
                yield sse(state)
            await asyncio.sleep(0.4)

    return StreamingResponse(stream(), media_type="text/event-stream")


@app.get("/api/health")
async def health() -> dict:
    return {"app": "dragon-adoption-agency"}


@app.get("/")
async def home() -> FileResponse:
    return FileResponse(STATIC / "index.html")


app.mount("/", StaticFiles(directory=STATIC, html=True), name="static")
