import asyncio
import importlib
import time
from collections import Counter
from uuid import uuid4

from temporalio.client import Client

from agency import office, store
from agency.domain import APPLICANTS, Case, Settings
from agency.registry import ARCHITECTURES


def new_case(arch: str, applicant: str, **settings) -> Case:
    case = Case(id=f"test-{arch}-{uuid4().hex[:8]}", applicant=APPLICANTS[applicant], settings=Settings(**settings))
    store.create_case(case.id, arch, case.model_dump())
    return case


async def start(client: Client | None, arch: str, case: Case, queue: str) -> None:
    spec = ARCHITECTURES[arch]
    if spec.kind == "temporal":
        workflow = getattr(importlib.import_module(spec.module), spec.workflow)
        await client.start_workflow(workflow.run, case, id=case.id, task_queue=queue)
    else:
        store.add_job(case.id, "start")


async def answer(client: Client | None, arch: str, case: Case, approved: bool) -> None:
    store.update_case(case.id, decision=int(approved), status="working")
    if ARCHITECTURES[arch].kind == "temporal":
        await client.get_workflow_handle(case.id).signal("boss_decides", approved)
    elif ARCHITECTURES[arch].kind == "graph":
        store.add_job(case.id, "answer", approved=approved)


async def until(check, seconds=40, what="condition"):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if value := check():
            return value
        await asyncio.sleep(0.05)
    raise AssertionError(f"timed out waiting for {what}")


async def finish(client: Client | None, arch: str, case: Case) -> dict:
    if ARCHITECTURES[arch].kind == "temporal":
        result = await asyncio.wait_for(client.get_workflow_handle(case.id).result(), 60)
        return result if isinstance(result, dict) else result.model_dump()
    record = await until(lambda: (c := store.get_case(case.id))["status"] in ("done", "failed") and c, what=case.id)
    assert record["status"] == "done", record["error"]
    return record["outcome"]


def calls(case: Case) -> Counter:
    return Counter(t["key"] for t in store.read_trace(case.id) if t["kind"] in ("call", "model"))


async def temporal_client() -> Client | None:
    try:
        return await office.connect()
    except RuntimeError:
        return None
