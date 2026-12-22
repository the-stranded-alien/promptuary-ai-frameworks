from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt


class State(TypedDict, total=False):
    approved: bool


def ask_boss(state: State):
    print("  ask_boss starts from the top")
    approved = interrupt("May Milo have a dragon?")  # pauses here the first time
    print("  the boss said", approved)
    return {"approved": approved}


builder = StateGraph(State)
builder.add_node(ask_boss)
builder.add_edge(START, "ask_boss")
builder.add_edge("ask_boss", END)
graph = builder.compile(checkpointer=InMemorySaver())

config = {"configurable": {"thread_id": "milo"}}  # the name of the saved case

print("First run")
paused = graph.invoke({}, config)
print("  paused with:", paused["__interrupt__"][0].value)

print("Resume, perhaps days later")
print(" ", graph.invoke(Command(resume=True), config))
