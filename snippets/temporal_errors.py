import asyncio
import uuid
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.exceptions import ActivityError, ApplicationError
from temporalio.worker import Worker


@activity.defn
async def charge(card: str) -> str:
    print("  charging", card)
    if card == "expired":
        # Trying again cannot help, so say so.
        raise ApplicationError("This card has expired", type="CardExpired", non_retryable=True)
    return "paid"


@workflow.defn
class Payment:
    @workflow.run
    async def run(self, cards: list[str]) -> str:
        for card in cards:
            try:
                return await workflow.execute_activity(
                    charge, card, start_to_close_timeout=timedelta(seconds=5)
                )
            except ActivityError as error:  # arrives only after retrying has ended
                workflow.logger.info("Card failed: %s", error.cause)
        return "ask for another card"


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="errors", workflows=[Payment], activities=[charge]):
        for cards in (["expired", "good"], ["expired"]):
            name = f"payment-{uuid.uuid4().hex[:6]}"
            print(await client.execute_workflow(Payment.run, cards, id=name, task_queue="errors"))


if __name__ == "__main__":
    import logging

    logging.disable(logging.WARNING)  # keep the output short
    asyncio.run(main())
