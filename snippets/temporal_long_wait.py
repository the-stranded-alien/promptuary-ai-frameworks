import asyncio
import time
from datetime import timedelta

from temporalio import workflow
from temporalio.testing import WorkflowEnvironment
from temporalio.worker import Worker


@workflow.defn
class Reminders:
    @workflow.run
    async def run(self) -> str:
        for week in range(1, 5):
            await workflow.sleep(timedelta(days=7))  # a durable timer, not a sleeping process
            workflow.logger.info("Week %s: is the subscription still active?", week)
        return f"Checked in 4 times by {workflow.now():%d %B %Y}"


async def main():
    started = time.monotonic()
    # A test server that skips waiting, so a month passes at once.
    async with await WorkflowEnvironment.start_time_skipping() as env:
        async with Worker(env.client, task_queue="wait", workflows=[Reminders]):
            print(
                await env.client.execute_workflow(Reminders.run, id="reminders", task_queue="wait")
            )
    print(f"Real time: {time.monotonic() - started:.1f} seconds")


if __name__ == "__main__":
    asyncio.run(main())
