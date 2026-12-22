import asyncio
import uuid
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.exceptions import ActivityError, ApplicationError
from temporalio.worker import Worker


@activity.defn
async def step(name: str) -> None:
    print("  ", name)
    if name == "book the courier":
        raise ApplicationError("No courier today", non_retryable=True)


@workflow.defn
class Order:
    @workflow.run
    async def run(self) -> str:
        async def do(name: str) -> None:
            await workflow.execute_activity(step, name, start_to_close_timeout=timedelta(seconds=5))

        undo: list[str] = []
        try:
            for action, opposite in [
                ("reserve the book", "put the book back"),
                ("take the payment", "return the payment"),
                ("book the courier", "cancel the courier"),
            ]:
                undo.append(opposite)  # first, in case the action works but its answer is lost
                await do(action)
            return "ordered"
        except ActivityError:
            for opposite in reversed(undo):
                await do(opposite)
            return "cancelled, and nothing is left half done"


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="saga", workflows=[Order], activities=[step]):
        name = f"order-{uuid.uuid4().hex[:6]}"
        print(await client.execute_workflow(Order.run, id=name, task_queue="saga"))


if __name__ == "__main__":
    import logging

    logging.disable(logging.WARNING)  # keep the output short
    asyncio.run(main())
