from operator import add
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph


class State(TypedDict):
    latest: str  # no reducer: a new value replaces the old one
    notes: Annotated[list[str], add]  # with a reducer: new values are added to the list


def inspect_home(state):
    return {"notes": ["home: stone"]}


def check_references(state):
    return {"notes": ["references: glowing"]}


def summarise(state):
    return {"latest": f"{len(state['notes'])} notes collected"}


builder = StateGraph(State)
for node in (inspect_home, check_references, summarise):
    builder.add_node(node)

# Two edges leave START, so both checks run in the same super-step, in parallel.
builder.add_edge(START, "inspect_home")
builder.add_edge(START, "check_references")
builder.add_edge(["inspect_home", "check_references"], "summarise")  # wait for both
builder.add_edge("summarise", END)

for step in builder.compile().stream({"notes": []}, stream_mode="updates"):
    print(step)
