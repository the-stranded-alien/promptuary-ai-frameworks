from dataclasses import dataclass

from langchain.agents import AgentState, create_agent
from langchain.messages import ToolMessage
from langchain.tools import ToolRuntime, tool
from langgraph.types import Command

from agency.practice import call, pretend_chat_model


@dataclass
class Customer:  # context: fixed for one run, and never shown to the model
    id: str


class ShopState(AgentState):  # state: changes during the run
    basket: list[str]


@tool
def add_to_basket(title: str, runtime: ToolRuntime[Customer, ShopState]) -> Command:
    """Add a book to the customer's basket."""
    basket = [*runtime.state.get("basket", []), title]
    print(f"customer {runtime.context.id} now has {basket}")
    message = ToolMessage(f"Added {title}", tool_call_id=runtime.tool_call_id)
    return Command(update={"basket": basket, "messages": [message]})


agent = create_agent(
    pretend_chat_model(call("add_to_basket", title="Dune"), "Dune is in your basket."),
    tools=[add_to_basket],
    state_schema=ShopState,
    context_schema=Customer,
)

state = agent.invoke({"messages": [{"role": "user", "content": "I'll take Dune"}]}, context=Customer("c-42"))
print("basket:", state["basket"])
print("what the model sees of the tool:", list(add_to_basket.tool_call_schema.model_fields))
