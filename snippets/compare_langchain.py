from langchain.agents import create_agent
from langchain.agents.middleware import ModelCallLimitMiddleware, PIIMiddleware
from langchain.agents.structured_output import ToolStrategy
from pydantic import BaseModel

from agency.practice import call, pretend_chat_model


class Refund(BaseModel):
    order: str
    euros: float


reader = create_agent(
    pretend_chat_model(call("Refund", order="B99", euros=900)),
    response_format=ToolStrategy(Refund),
    middleware=[PIIMiddleware("email"), ModelCallLimitMiddleware(run_limit=5)],  # ready-made rules
)


def handle(message: str) -> str:
    state = reader.invoke({"messages": [{"role": "user", "content": message}]})
    refund = state["structured_response"]
    if refund.euros <= 100:
        return f"{refund.order} is refunded"
    return f"{refund.order} needs a manager"  # waiting for one is up to you


print(handle("Please refund order B99, it cost 900 euros"))
