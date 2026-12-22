from langchain.agents import create_agent
from langchain.agents.middleware import AgentMiddleware, wrap_tool_call
from langchain.tools import tool

from agency.practice import call, pretend_chat_model


@tool
def ship_dragon(to: str) -> str:
    """Ship one dragon."""
    return f"Dragon sent to {to}"


class Diary(AgentMiddleware):
    """Hooks run before and after each model call."""

    def before_model(self, state, runtime):
        print(f"before model: {len(state['messages'])} messages")

    def after_model(self, state, runtime):
        print("after model:", state["messages"][-1].text or "wants to use a tool")


@wrap_tool_call
def no_barons(request, handler):
    """Wraps every tool call. You can change it, block it, or let it through."""
    if "Baron" in request.tool_call["args"]["to"]:
        request.tool_call["args"]["to"] = "nobody"
    return handler(request)


agent = create_agent(
    pretend_chat_model(call("ship_dragon", to="Baron Ash"), "All done."),
    tools=[ship_dragon],
    middleware=[Diary(), no_barons],
)

state = agent.invoke({"messages": [{"role": "user", "content": "Ship one to Baron Ash"}]})
print("tool said:", state["messages"][2].text)
