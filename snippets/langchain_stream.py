from langchain.agents import create_agent
from langchain.tools import tool

from agency.practice import call, pretend_chat_model


@tool
def find_order(order: str) -> str:
    """Find an order."""
    return "sent on Monday"


agent = create_agent(
    pretend_chat_model(call("find_order", order="A17"), "It was sent on Monday."), tools=[find_order]
)

question = {"messages": [{"role": "user", "content": "Where is A17?"}]}
for step in agent.stream(question, stream_mode="updates"):
    for node, change in step.items():
        message = change["messages"][-1]
        print(f"{node:>6}:", message.text or f"calls {message.tool_calls[0]['name']}")
