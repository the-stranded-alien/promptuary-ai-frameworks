import asyncio
import uuid
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.common import RetryPolicy
from temporalio.worker import Worker


@activity.defn
async def import_books(total: int) -> str:
    info = activity.info()
    start = info.heartbeat_details[0] if info.heartbeat_details else 0
    print(f"  attempt {info.attempt} starts at book {start}")
    for done in range(start + 1, total + 1):
        activity.heartbeat(done)  # "still alive, and this is how far I am"
        await asyncio.sleep(0.05)
        if info.attempt == 1 and done == 6:
            raise ConnectionError("The connection dropped")
    return f"{total} books imported"


@workflow.defn
class Import:
    @workflow.run
    async def run(self) -> str:
        return await workflow.execute_activity(
            import_books,
            10,
            start_to_close_timeout=timedelta(hours=2),  # the whole import may be slow
            heartbeat_timeout=timedelta(seconds=10),  # but silence means it is dead
            retry_policy=RetryPolicy(initial_interval=timedelta(milliseconds=200)),
        )


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="beat", workflows=[Import], activities=[import_books]):
        name = f"import-{uuid.uuid4().hex[:6]}"
        print(await client.execute_workflow(Import.run, id=name, task_queue="beat"))


if __name__ == "__main__":
    import logging

    logging.disable(logging.WARNING)  # keep the output short
    asyncio.run(main())
