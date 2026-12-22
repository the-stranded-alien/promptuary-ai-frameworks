from langchain.agents import create_agent
from langchain.tools import tool

from agency.practice import call, pretend_chat_model


@tool
def count_copies(title: str) -> int:
    """Count the copies of one book that are in stock."""
    return {"Dune": 3, "Emma": 1}[title]


agent = create_agent(
    pretend_chat_model(call("count_copies", title="Dune"), "We have 3 copies of Dune."),
    tools=[count_copies],
    system_prompt="You answer customers of an online bookshop.",
)

state = agent.invoke({"messages": [{"role": "user", "content": "Do you have Dune?"}]})

# You get the whole conversation back, not just the last answer.
for message in state["messages"]:
    print(f"{message.type:>6}:", message.text or [c["name"] for c in message.tool_calls])
