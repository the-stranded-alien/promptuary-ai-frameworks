import asyncio
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.worker import Worker


@activity.defn
async def inspect_home(name: str) -> int:
    """An Activity: touches the outside world, may fail, is retried."""
    return 9 if name == "Greta" else 2


@workflow.defn
class Adoption:
    """A Workflow: decides what happens next."""

    @workflow.run
    async def run(self, name: str) -> str:
        fire_safety = await workflow.execute_activity(
            inspect_home, name, start_to_close_timeout=timedelta(seconds=5)
        )
        return f"{name} is {'accepted' if fire_safety >= 7 else 'declined'}"


async def main():
    client = await Client.connect("localhost:7233")
    # The Worker is your process. It asks the Temporal server for work on a task queue.
    async with Worker(client, task_queue="hello", workflows=[Adoption], activities=[inspect_home]):
        handle = await client.start_workflow(
            Adoption.run, "Greta", id=f"hello-{workflow_id()}", task_queue="hello"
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
