from langchain.agents import create_agent
from langchain.agents.middleware import HumanInTheLoopMiddleware
from langchain.tools import tool
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from agency.practice import call, pretend_chat_model


@tool
def refund_order(order: str) -> str:
    """Refund one order."""
    print(f"  (refunding order {order})")
    return "refunded"


agent = create_agent(
    pretend_chat_model(call("refund_order", order="A17"), "Order A17 has been refunded."),
    tools=[refund_order],
    middleware=[HumanInTheLoopMiddleware(interrupt_on={"refund_order": True})],
    checkpointer=InMemorySaver(),  # needed, because a paused agent must be saved somewhere
)

config = {"configurable": {"thread_id": "chat-1"}}
paused = agent.invoke({"messages": [{"role": "user", "content": "Refund order A17"}]}, config)
print("Paused:", paused["__interrupt__"][0].value["action_requests"][0]["name"])

done = agent.invoke(Command(resume={"decisions": [{"type": "approve"}]}), config)
print(done["messages"][-1].text)
