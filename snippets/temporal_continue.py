import asyncio
import uuid

from temporalio import workflow
from temporalio.client import Client
from temporalio.worker import Worker


@workflow.defn
class Subscription:
    @workflow.run
    async def run(self, month: int = 1) -> str:
        for _ in range(3):  # three months in one run, to keep each history short
            await workflow.sleep(0.05)  # a month, in real life
            if month == 6:
                return f"ended after {month} months"
            month += 1
        # Start again with an empty history. Only the arguments come along.
        workflow.continue_as_new(month)


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="long", workflows=[Subscription]):
        name = f"subscription-{uuid.uuid4().hex[:6]}"
        first = await client.start_workflow(Subscription.run, id=name, task_queue="long")
        print(await first.result())  # follows the chain to its end
        last = await client.get_workflow_handle(name).describe()
        print("Same ID, a different run:", first.result_run_id != last.run_id)
        print("Events in the last run:", last.history_length)


if __name__ == "__main__":
    asyncio.run(main())
