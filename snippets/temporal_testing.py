import asyncio
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.runtime import Runtime, TelemetryConfig
from temporalio.testing import WorkflowEnvironment
from temporalio.worker import Worker


@activity.defn
async def send_email(to: str) -> str:
    raise RuntimeError("A test must never send a real email")


@workflow.defn
class Reminder:
    @workflow.run
    async def run(self, to: str) -> str:
        await workflow.sleep(timedelta(days=30))
        return await workflow.execute_activity(
            send_email, to, start_to_close_timeout=timedelta(seconds=5)
        )


@activity.defn(name="send_email")  # the same name, so the Workflow does not notice
async def pretend_send_email(to: str) -> str:
    return f"pretended to write to {to}"


async def test_reminder():
    async with await WorkflowEnvironment.start_time_skipping() as env:
        async with Worker(
            env.client, task_queue="test", workflows=[Reminder], activities=[pretend_send_email]
        ):
            result = await env.client.execute_workflow(
                Reminder.run, "sam@example.com", id="test", task_queue="test"
            )
    assert result == "pretended to write to sam@example.com"
    print("Passed. 30 days went by in a moment.")


if __name__ == "__main__":
    Runtime.set_default(Runtime(telemetry=TelemetryConfig(logging=None)))  # keep the output short
    asyncio.run(test_reminder())
