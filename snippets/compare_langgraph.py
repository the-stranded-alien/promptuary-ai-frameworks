from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt


class State(TypedDict, total=False):
    order: str
    euros: float
    result: str


def read(state: State):
    return {"order": "B99", "euros": 900}  # an agent could do this step


def ask_manager(state: State) -> Command:
    approved = interrupt(f"Refund {state['euros']} euros?")  # saved, and paused
    return Command(goto="refund" if approved else END)


def refund(state: State):
    return {"result": f"{state['order']} is refunded"}


builder = StateGraph(State)
builder.add_node(read)
builder.add_node(ask_manager, destinations=("refund", END))
builder.add_node(refund)
builder.add_edge(START, "read")
builder.add_conditional_edges("read", lambda s: "refund" if s["euros"] <= 100 else "ask_manager")
builder.add_edge("refund", END)
graph = builder.compile(checkpointer=InMemorySaver())

config = {"configurable": {"thread_id": "B99"}}
print("asks:", graph.invoke({}, config)["__interrupt__"][0].value)
print(graph.invoke(Command(resume=True), config)["result"])
