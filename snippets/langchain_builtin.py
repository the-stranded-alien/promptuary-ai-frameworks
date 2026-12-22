from langchain.agents import create_agent
from langchain.agents.middleware import ModelCallLimitMiddleware, PIIMiddleware, ToolRetryMiddleware
from langchain.tools import tool

from agency.practice import call, pretend_chat_model

tries = 0


@tool
def find_order(order: str) -> str:
    """Find an order."""
    global tries
    tries += 1
    if tries == 1:
        raise ConnectionError("The order system did not answer")
    return "sent on Monday"


agent = create_agent(
    pretend_chat_model(call("find_order", order="A17")),  # asks for the same tool for ever
    tools=[find_order],
    middleware=[
        PIIMiddleware("email", strategy="redact"),
        ToolRetryMiddleware(max_retries=2, initial_delay=0.1),
        ModelCallLimitMiddleware(run_limit=2, exit_behavior="end"),
    ],
)

state = agent.invoke({"messages": [{"role": "user", "content": "I am sam@example.com, where is A17?"}]})
for message in state["messages"]:
    print(f"{message.type:>6}:", message.text or [c["name"] for c in message.tool_calls])
print("The tool ran", tries, "times")
