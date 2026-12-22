import asyncio
import uuid
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.worker import Worker


@activity.defn
async def check(order: str) -> str:
    await asyncio.sleep(0.3)
    return f"{order} is fine"


@workflow.defn
class CheckOrder:  # a child Workflow: its own ID, its own history
    @workflow.run
    async def run(self, order: str) -> str:
        return await workflow.execute_activity(
            check, order, start_to_close_timeout=timedelta(seconds=5)
        )


@workflow.defn
class CheckAll:
    @workflow.run
    async def run(self, orders: list[str]) -> list[str]:
        parent = workflow.info().workflow_id
        started = workflow.time()  # not time.time(): this value is the same on replay
        results = await asyncio.gather(
            *(workflow.execute_child_workflow(CheckOrder.run, o, id=f"{parent}/{o}") for o in orders)
        )
        workflow.logger.info("took %.1f seconds", workflow.time() - started)
        return list(results)


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="many", workflows=[CheckAll, CheckOrder], activities=[check]):
        name = f"check-{uuid.uuid4().hex[:6]}"
        orders = ["A17", "B99", "C03"]
        for line in await client.execute_workflow(CheckAll.run, orders, id=name, task_queue="many"):
            print(line)


if __name__ == "__main__":
    asyncio.run(main())
