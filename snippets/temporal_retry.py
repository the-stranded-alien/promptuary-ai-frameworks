import asyncio
import uuid
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.common import RetryPolicy
from temporalio.worker import Worker


@activity.defn
async def search_registry() -> str:
    attempt = activity.info().attempt
    print("  attempt", attempt)
    if attempt < 3:
        raise ConnectionError("The registry is asleep")
    return "no missing dragons"


@workflow.defn
class Search:
    @workflow.run
    async def run(self) -> str:
        return await workflow.execute_activity(
            search_registry,
            start_to_close_timeout=timedelta(seconds=5),
            retry_policy=RetryPolicy(
                initial_interval=timedelta(milliseconds=300),
                backoff_coefficient=2,
                maximum_attempts=5,  # leave this out and Temporal keeps trying
            ),
        )


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="retry", workflows=[Search], activities=[search_registry]):
        print(
            await client.execute_workflow(
                Search.run, id=f"retry-{uuid.uuid4().hex[:6]}", task_queue="retry"
            )
        )


if __name__ == "__main__":
    import logging

    logging.disable(logging.WARNING)  # keep the output short
    asyncio.run(main())
