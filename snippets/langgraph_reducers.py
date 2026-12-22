from operator import add
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph


class State(TypedDict):
    latest: str  # no reducer: a new value replaces the old one
    notes: Annotated[list[str], add]  # with a reducer: new values are added to the list


def check_payment(state):
    return {"notes": ["payment: received"]}


def check_delivery(state):
    return {"notes": ["delivery: late"]}


def summarise(state):
    return {"latest": f"{len(state['notes'])} notes collected"}


builder = StateGraph(State)
for node in (check_payment, check_delivery, summarise):
    builder.add_node(node)

# Two edges leave START, so both checks run in the same super-step, in parallel.
builder.add_edge(START, "check_payment")
builder.add_edge(START, "check_delivery")
builder.add_edge(["check_payment", "check_delivery"], "summarise")  # wait for both
builder.add_edge("summarise", END)

for step in builder.compile().stream({"notes": []}, stream_mode="updates"):
    print(step)
