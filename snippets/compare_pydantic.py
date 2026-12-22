from pydantic import BaseModel
from pydantic_ai import Agent

from agency.practice import call, pretend_model


class Refund(BaseModel):
    order: str
    euros: float


reader = Agent(pretend_model(call("answer", order="B99", euros=900)), output_type=Refund)


def handle(message: str) -> str:
    refund = reader.run_sync(message).output  # a checked Refund, or an exception
    if refund.euros <= 100:
        return f"{refund.order} is refunded"
    return f"{refund.order} needs a manager"  # waiting for one is up to you


print(handle("Please refund order B99, it cost 900 euros"))
