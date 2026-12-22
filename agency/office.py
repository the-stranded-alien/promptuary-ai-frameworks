"""The office: one process that does all the work. Kill it and the lights go out.

It has two jobs:
  1. Run cases that have no Temporal in them, one asyncio task per case.
  2. Be the Temporal Worker for cases that do.
"""

import asyncio
import os
import traceback

from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.types import Command
from pydantic_ai_harness.temporal import PydanticAIPlugin
from temporalio.client import Client
from temporalio.langgraph import LangGraphPlugin
from temporalio.worker import Worker

from agency import all_four, services, store
from agency.domain import Case
from agency.pairs import langchain_temporal, langgraph_temporal, pydantic_temporal
from agency.registry import ARCHITECTURES, Architecture
from agency.solo import temporal_flow
from agency.trios import (
    langchain_langgraph_temporal,
    pydantic_langchain_temporal,
    pydantic_langgraph_temporal,
)

TASK_QUEUE = os.environ.get("AGENCY_TASK_QUEUE", "dragon-agency")
TEMPORAL = os.environ.get("TEMPORAL_ADDRESS", "localhost:7233")


# --- 1. cases without Temporal -------------------------------------------------------------


async def run_script(arch: Architecture, case: Case) -> None:
    outcome = await arch.load().run(case)
    store.update_case(case.id, status="done", outcome=outcome.model_dump())


async def run_graph(arch: Architecture, case: Case, action: str, data: dict) -> None:
    """Run a LangGraph graph with a checkpointer that saves to disk after every step."""
    config = {"configurable": {"thread_id": case.id}}
    if action == "start":
        given = {"look": 0}
    elif action == "answer":
        given = Command(resume=data["approved"])  # the return value of interrupt()
    else:
        given = None  # carry on from the last checkpoint
        if action == "rewind":
            config["configurable"]["checkpoint_id"] = data["checkpoint_id"]

    async with AsyncSqliteSaver.from_conn_string(str(store.CHECKPOINTS)) as saver:
        app = arch.load().build_graph().compile(checkpointer=saver)
        async for task in app.astream(given, config, context=case, stream_mode="tasks", durability="sync"):
            trace_node(case.id, task)
        now = await app.aget_state({"configurable": {"thread_id": case.id}})

    if now.next:
        store.update_case(case.id, status="waiting")
    else:
        store.update_case(case.id, status="done", outcome=now.values["outcome"])


def trace_node(case_id: str, task: dict) -> None:
    name = task["name"]
    if "input" in task:
        store.trace(case_id, "langgraph", "node_start", f"Node started: {name}", stage=name)
    elif task.get("interrupts"):
        store.trace(case_id, "langgraph", "interrupt", f"interrupt() paused the graph at {name}", stage=name)
    elif task.get("error"):
        store.trace(case_id, "langgraph", "error", f"Node failed: {name}", stage=name)
    else:
        store.trace(case_id, "langgraph", "node_end", f"Node finished: {name}", stage=name)


async def do_job(job: dict) -> None:
    record = store.get_case(job["case_id"])
    case, arch = Case(**record["body"]), ARCHITECTURES[record["arch"]]
    services.set_case(case.id)
    try:
        if arch.kind == "graph":
            await run_graph(arch, case, job["action"], job["data"])
        else:
            await run_script(arch, case)
    except Exception as error:
        traceback.print_exc()
        store.trace(case.id, "office", "error", f"{type(error).__name__}: {error}")
        store.update_case(case.id, status="failed", error=f"{type(error).__name__}: {error}")


async def answer_jobs() -> None:
    running: set[asyncio.Task] = set()
    while True:
        while job := store.take_job():
            task = asyncio.create_task(do_job(job))
            running.add(task)
            task.add_done_callback(running.discard)
        await asyncio.sleep(0.1)


# --- 2. the Temporal Worker ----------------------------------------------------------------


def build_worker(client: Client, task_queue: str = TASK_QUEUE) -> Worker:
    return Worker(
        client,
        task_queue=task_queue,
        workflows=[
            temporal_flow.AdoptionWorkflow,
            pydantic_temporal.PydanticTemporalWorkflow,
            langchain_temporal.LangChainTemporalWorkflow,
            langgraph_temporal.LangGraphTemporalWorkflow,
            pydantic_langgraph_temporal.PydanticLangGraphTemporalWorkflow,
            langchain_langgraph_temporal.LangChainLangGraphTemporalWorkflow,
            pydantic_langchain_temporal.PydanticLangChainTemporalWorkflow,
            all_four.AllFourWorkflow,
        ],
        activities=[*temporal_flow.ACTIVITIES, *langchain_temporal.ACTIVITIES],
        plugins=[
            LangGraphPlugin(
                graphs={
                    "langgraph_temporal": langgraph_temporal.build_graph(),
                    "clerk_map_a": pydantic_langgraph_temporal.build_graph(fine_grained=False),
                    "clerk_map_b": pydantic_langgraph_temporal.build_graph(fine_grained=True),
                    "specialist_map_a": langchain_langgraph_temporal.build_graph(fine_grained=False),
                    "specialist_map_b": langchain_langgraph_temporal.build_graph(fine_grained=True),
                    "specialist": langchain_langgraph_temporal.build_specialist(),
                    "all_four": all_four.build_graph(),
                }
            )
        ],
    )


async def connect() -> Client:
    # PydanticAIPlugin also makes Pydantic models travel safely in and out of the Event History.
    return await Client.connect(TEMPORAL, plugins=[PydanticAIPlugin()])


async def run_worker() -> None:
    while True:
        try:
            client = await connect()
            break
        except RuntimeError:
            await asyncio.sleep(2)  # Temporal is not up yet. Everything else still works.
    print("Office: Temporal worker is ready", flush=True)
    await build_worker(client).run()


async def main() -> None:
    store.setup()
    print(f"Office: open for business (process {os.getpid()})", flush=True)
    await asyncio.gather(answer_jobs(), run_worker())


if __name__ == "__main__":
    asyncio.run(main())
