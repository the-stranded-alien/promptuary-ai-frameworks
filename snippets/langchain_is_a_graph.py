from langchain.agents import create_agent
from langchain.agents.middleware import ModelCallLimitMiddleware, PIIMiddleware
from langchain.tools import tool

from agency.practice import pretend_chat_model


@tool
def find_order() -> str:
    """Find an order."""
    return "A17"


plain = create_agent(pretend_chat_model("hi"), tools=[find_order])
strict = create_agent(
    pretend_chat_model("hi"),
    tools=[find_order],
    middleware=[ModelCallLimitMiddleware(run_limit=5), PIIMiddleware("email")],
)

print("create_agent returned a", type(plain).__module__, type(plain).__name__)
print("nodes without middleware:", [n for n in plain.nodes if n != "__start__"])
print("nodes with middleware:")
for node in strict.nodes:
    print("  ", node)
