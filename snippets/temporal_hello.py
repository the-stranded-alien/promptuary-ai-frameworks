import asyncio
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.worker import Worker


@activity.defn
async def find_total(order: str) -> int:
    """An Activity: touches the outside world, may fail, is retried."""
    return 20 if order == "A17" else 900


@workflow.defn
class Refund:
    """A Workflow: decides what happens next."""

    @workflow.run
    async def run(self, order: str) -> str:
        total = await workflow.execute_activity(
            find_total, order, start_to_close_timeout=timedelta(seconds=5)
        )
        return f"{order} is {'refunded' if total <= 100 else 'waiting for a manager'}"


async def main():
    client = await Client.connect("localhost:7233")
    # The Worker is your process. It asks the Temporal server for work on a task queue.
    async with Worker(client, task_queue="hello", workflows=[Refund], activities=[find_total]):
        handle = await client.start_workflow(
            Refund.run, "A17", id=f"hello-{workflow_id()}", task_queue="hello"
        )
        print(await handle.result())
        async for event in handle.fetch_history_events():
            print(
                f"  {event.event_id:>2}",
                event.WhichOneof("attributes").removesuffix("_event_attributes"),
            )


def workflow_id():
    import uuid

    return uuid.uuid4().hex[:6]


if __name__ == "__main__":
    asyncio.run(main())
