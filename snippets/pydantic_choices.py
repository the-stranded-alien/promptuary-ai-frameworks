from pydantic import BaseModel
from pydantic_ai import Agent, ToolOutput

from agency.practice import pretend_model


class Refund(BaseModel):
    order: str
    euros: float


class Question(BaseModel):
    """Something is missing, so ask the customer."""

    text: str


agent = Agent(
    pretend_model(("ask", {"text": "Which order is it about?"}), ("refund", {"order": "A17", "euros": 20})),
    output_type=[ToolOutput(Refund, name="refund"), ToolOutput(Question, name="ask")],
)

history = []
for message in ["I want my money back", "Order A17"]:
    result = agent.run_sync(message, message_history=history)
    history = result.all_messages()
    match result.output:  # your type checker knows there are exactly two cases
        case Question(text=text):
            print("Ask the customer:", text)
        case Refund(order=order, euros=euros):
            print(f"Refund {euros} euros for {order}")
