import asyncio
import random
import uuid

from temporalio import workflow
from temporalio.client import Client
from temporalio.runtime import Runtime, TelemetryConfig
from temporalio.worker import Replayer, Worker


@workflow.defn(sandboxed=False)
class Careful:
    @workflow.run
    async def run(self) -> str:
        # workflow.random() is seeded from the history, so a replay gets the same number.
        await asyncio.sleep(0.1 if workflow.random().random() < 2 else 0)
        return "fine"


@workflow.defn(sandboxed=False)
class Careless:
    rolls = 0

    @workflow.run
    async def run(self) -> str:
        # Different on each run: the first time it sleeps, on replay it does not.
        Careless.rolls += 1
        random.seed(Careless.rolls)
        if Careless.rolls == 1:
            await asyncio.sleep(0.1)
        return "fine, for now"


async def main():
    client = await Client.connect("localhost:7233")
    for flow in (Careful, Careless):
        async with Worker(client, task_queue="replay", workflows=[flow]):
            handle = await client.start_workflow(
                flow.run, id=f"replay-{uuid.uuid4().hex[:6]}", task_queue="replay"
            )
            print(flow.__name__, "ran:", await handle.result())
        # This is what happens after a crash: run the code again against the saved history.
        history = await handle.fetch_history()
        result = await Replayer(workflows=[flow]).replay_workflow(
            history, raise_on_replay_failure=False
        )
        print(
            "   replay:",
            type(result.replay_failure).__name__
            if result.replay_failure
            else "matches the history",
        )


if __name__ == "__main__":
    import logging

    logging.disable(logging.ERROR)  # these two lines only keep the output short
    Runtime.set_default(Runtime(telemetry=TelemetryConfig(logging=None)))
    asyncio.run(main())
