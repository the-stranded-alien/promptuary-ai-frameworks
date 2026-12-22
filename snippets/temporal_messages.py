import asyncio
import uuid

from temporalio import workflow
from temporalio.client import Client
from temporalio.worker import Worker


@workflow.defn
class Approval:
    def __init__(self) -> None:
        self.answer: bool | None = None

    @workflow.signal
    def decide(self, approved: bool) -> None:
        """Signal: tell the Workflow something. No reply."""
        self.answer = approved

    @workflow.query
    def status(self) -> str:
        """Query: look, but do not touch."""
        return "waiting" if self.answer is None else "decided"

    @workflow.update
    def change_mind(self, approved: bool) -> str:
        """Update: change something and get a reply."""
        self.answer = approved
        return f"Noted: {approved}"

    @workflow.run
    async def run(self) -> str:
        await workflow.wait_condition(lambda: self.answer is not None)
        await workflow.sleep(1)  # a little time for the manager to change their mind
        return "approved" if self.answer else "declined"


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="messages", workflows=[Approval]):
        handle = await client.start_workflow(
            Approval.run, id=f"approval-{uuid.uuid4().hex[:6]}", task_queue="messages"
        )
        print("Query: ", await handle.query(Approval.status))
        await handle.signal(Approval.decide, False)
        print("Query: ", await handle.query(Approval.status))
        print("Update:", await handle.execute_update(Approval.change_mind, True))
        print("Result:", await handle.result())


if __name__ == "__main__":
    asyncio.run(main())
