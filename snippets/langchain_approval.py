from langchain.agents import create_agent
from langchain.agents.middleware import HumanInTheLoopMiddleware
from langchain.tools import tool
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from agency.practice import call, pretend_chat_model


@tool
def ship_dragon(to: str) -> str:
    """Ship one dragon."""
    print(f"  (shipping a dragon to {to})")
    return "shipped"


agent = create_agent(
    pretend_chat_model(call("ship_dragon", to="Milo"), "The dragon is on its way."),
    tools=[ship_dragon],
    middleware=[HumanInTheLoopMiddleware(interrupt_on={"ship_dragon": True})],
    checkpointer=InMemorySaver(),  # needed, because a paused agent must be saved somewhere
)

config = {"configurable": {"thread_id": "milo"}}
paused = agent.invoke({"messages": [{"role": "user", "content": "Send Milo a dragon"}]}, config)
print("Paused:", paused["__interrupt__"][0].value["action_requests"][0]["name"])

done = agent.invoke(Command(resume={"decisions": [{"type": "approve"}]}), config)
print(done["messages"][-1].text)
