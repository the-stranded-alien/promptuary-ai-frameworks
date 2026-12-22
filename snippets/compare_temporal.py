import asyncio
import uuid
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.worker import Worker


@activity.defn
async def read(message: str) -> tuple[str, float]:
    return "B99", 900  # an agent could do this step


@activity.defn
async def refund(order: str) -> str:
    return f"{order} is refunded"


@workflow.defn
class HandleRefund:
    def __init__(self) -> None:
        self.approved: bool | None = None

    @workflow.signal
    def decide(self, approved: bool) -> None:
        self.approved = approved

    @workflow.run
    async def run(self, message: str) -> str:
        limit = timedelta(seconds=10)
        order, euros = await workflow.execute_activity(read, message, start_to_close_timeout=limit)
        if euros > 100:
            await workflow.wait_condition(lambda: self.approved is not None)  # for days, if needed
            if not self.approved:
                return "refused"
        return await workflow.execute_activity(refund, order, start_to_close_timeout=limit)


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="refunds", workflows=[HandleRefund], activities=[read, refund]):
        name = f"refund-{uuid.uuid4().hex[:6]}"
        message = "Please refund order B99, it cost 900 euros"
        handle = await client.start_workflow(HandleRefund.run, message, id=name, task_queue="refunds")
        await handle.signal(HandleRefund.decide, True)
        print(await handle.result())


if __name__ == "__main__":
    asyncio.run(main())
