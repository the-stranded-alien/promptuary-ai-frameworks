from langchain.agents import create_agent
from langchain.tools import tool

from agency.practice import call, pretend_chat_model


@tool
def count_dragons(kind: str) -> int:
    """Count the dragons of one kind that are ready for adoption."""
    return {"ember": 3, "frost": 1}[kind]


agent = create_agent(
    pretend_chat_model(call("count_dragons", kind="ember"), "We have 3 ember dragons."),
    tools=[count_dragons],
    system_prompt="You are a specialist at a dragon adoption agency.",
)

state = agent.invoke({"messages": [{"role": "user", "content": "Any ember dragons?"}]})

# You get the whole conversation back, not just the last answer.
for message in state["messages"]:
    print(f"{message.type:>6}:", message.text or [c["name"] for c in message.tool_calls])
