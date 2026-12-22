import asyncio
import uuid
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.worker import Worker

with workflow.unsafe.imports_passed_through():
    from pydantic import BaseModel
    from pydantic_ai import Agent
    from pydantic_ai_harness.temporal import PydanticAIPlugin, PydanticAIWorkflow, TemporalDurability

    from agency.practice import call, pretend_model

ORDERS = {"A17": 20, "B99": 900}  # your database
PAID: dict[str, int] = {}  # the payment service remembers every key


class Request(BaseModel):
    order: str
    reason: str


reader = Agent(
    pretend_model(call("find_order", order="B99"), call("answer", order="B99", reason="broken")),
    name="refund_reader",  # part of the Activity names, so keep it
    output_type=Request,
    capabilities=[TemporalDurability()],  # each model request and tool call is written down
)


@reader.tool_plain
async def find_order(order: str) -> int:
    """Find what an order cost."""
    print("  looking up", order)
    return ORDERS[order]


@activity.defn
async def get_total(order: str) -> int:
    return ORDERS[order]


@activity.defn
async def pay_back(order: str, euros: int) -> str:
    key = f"refund-{order}"  # the same on every attempt
    if key not in PAID:
        PAID[key] = euros
        print(f"  paying {euros} euros")
    return f"{euros} euros paid back for {order}"


STEP = {"start_to_close_timeout": timedelta(seconds=10)}


@workflow.defn
class RefundDesk(PydanticAIWorkflow):
    __pydantic_ai_agents__ = [reader]

    def __init__(self) -> None:
        self.answer: bool | None = None
        self.step = "reading"

    @workflow.signal
    def decide(self, approved: bool) -> None:
        self.answer = approved

    @workflow.query
    def status(self) -> str:
        return self.step

    @workflow.run
    async def run(self, message: str) -> str:
        request = (await reader.run(message)).output
        euros = await workflow.execute_activity(get_total, request.order, **STEP)
        if euros > 100:
            self.step = "waiting for a manager"
            await workflow.wait_condition(lambda: self.answer is not None)
            if not self.answer:
                return f"{request.order}: the manager said no"
        return await workflow.execute_activity(pay_back, args=[request.order, euros], **STEP)


async def main():
    client = await Client.connect("localhost:7233", plugins=[PydanticAIPlugin()])
    queue = f"refund-desk-{uuid.uuid4().hex[:6]}"

    def worker():
        return Worker(client, task_queue=queue, workflows=[RefundDesk], activities=[get_total, pay_back])

    print("Worker 1 starts")
    async with worker():
        handle = await client.start_workflow(
            RefundDesk.run, "My order B99 arrived broken.", id=queue, task_queue=queue
        )
        while await handle.query(RefundDesk.status) == "reading":
            await asyncio.sleep(0.1)
        print("Status:", await handle.query(RefundDesk.status))
    print("Worker 1 is gone")

    await handle.signal(RefundDesk.decide, True)
    print("The manager says yes, and nobody is listening")

    print("Worker 2 starts")
    async with worker():
        print("Result:", await handle.result())


if __name__ == "__main__":
    asyncio.run(main())
