from langchain.agents import create_agent
from langchain.agents.middleware import AgentMiddleware, wrap_tool_call
from langchain.tools import tool

from agency.practice import call, pretend_chat_model


@tool
def send_parcel(to: str) -> str:
    """Send a parcel."""
    return f"Parcel sent to {to}"


class Diary(AgentMiddleware):
    """Hooks run before and after each model call."""

    def before_model(self, state, runtime):
        print(f"before model: {len(state['messages'])} messages")

    def after_model(self, state, runtime):
        print("after model:", state["messages"][-1].text or "wants to use a tool")


@wrap_tool_call
def safe_address(request, handler):
    """Wraps every tool call. You can change it, block it, or let it through."""
    if "test" in request.tool_call["args"]["to"]:
        request.tool_call["args"]["to"] = "the returns desk"
    return handler(request)


agent = create_agent(
    pretend_chat_model(call("send_parcel", to="test address"), "All done."),
    tools=[send_parcel],
    middleware=[Diary(), safe_address],
)

state = agent.invoke({"messages": [{"role": "user", "content": "Send it to test address"}]})
print("tool said:", state["messages"][2].text)
