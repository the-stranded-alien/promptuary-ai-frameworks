import asyncio
import uuid
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.common import RetryPolicy
from temporalio.worker import Worker


@activity.defn
async def check_payment() -> str:
    attempt = activity.info().attempt
    print("  attempt", attempt)
    if attempt < 3:
        raise ConnectionError("The payment service is asleep")
    return "payment received"


@workflow.defn
class Check:
    @workflow.run
    async def run(self) -> str:
        return await workflow.execute_activity(
            check_payment,
            start_to_close_timeout=timedelta(seconds=5),
            retry_policy=RetryPolicy(
                initial_interval=timedelta(milliseconds=300),
                backoff_coefficient=2,
                maximum_attempts=5,  # leave this out and Temporal keeps trying
            ),
        )


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="retry", workflows=[Check], activities=[check_payment]):
        print(
            await client.execute_workflow(
                Check.run, id=f"retry-{uuid.uuid4().hex[:6]}", task_queue="retry"
            )
        )


if __name__ == "__main__":
    import logging

    logging.disable(logging.WARNING)  # keep the output short
    asyncio.run(main())
