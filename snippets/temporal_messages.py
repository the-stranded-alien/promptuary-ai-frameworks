import asyncio
import uuid

from temporalio import workflow
from temporalio.client import Client
from temporalio.worker import Worker


@workflow.defn
class BossDecision:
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
        await workflow.sleep(1)  # a little time for the boss to change their mind
        return "approved" if self.answer else "declined"


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="messages", workflows=[BossDecision]):
        handle = await client.start_workflow(
            BossDecision.run, id=f"boss-{uuid.uuid4().hex[:6]}", task_queue="messages"
        )
        print("Query: ", await handle.query(BossDecision.status))
        await handle.signal(BossDecision.decide, False)
        print("Query: ", await handle.query(BossDecision.status))
        print("Update:", await handle.execute_update(BossDecision.change_mind, True))
        print("Result:", await handle.result())


if __name__ == "__main__":
    asyncio.run(main())
