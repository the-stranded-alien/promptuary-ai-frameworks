from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt


class State(TypedDict, total=False):
    approved: bool


def ask_manager(state: State):
    print("  ask_manager starts from the top")
    approved = interrupt("Refund 900 euros?")  # pauses here the first time
    print("  the manager said", approved)
    return {"approved": approved}


builder = StateGraph(State)
builder.add_node(ask_manager)
builder.add_edge(START, "ask_manager")
builder.add_edge("ask_manager", END)
graph = builder.compile(checkpointer=InMemorySaver())

config = {"configurable": {"thread_id": "order-B99"}}  # the name of the saved run

print("First run")
paused = graph.invoke({}, config)
print("  paused with:", paused["__interrupt__"][0].value)

print("Resume, perhaps days later")
print(" ", graph.invoke(Command(resume=True), config))
