from typing import Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Command


class State(TypedDict, total=False):
    draft: str
    tries: int


def write(state: State):
    tries = state.get("tries", 0) + 1
    return {"tries": tries, "draft": "Sorry! " * tries + "Your parcel is late."}


def check(state: State) -> Command[Literal["write", "send"]]:
    """Changes the state and chooses the next node, in one step."""
    if len(state["draft"]) < 30 and state["tries"] < 3:
        print("too short:", state["draft"])
        return Command(goto="write")
    return Command(goto="send", update={"draft": state["draft"] + " We will refund the postage."})


def send(state: State):
    print("sent:     ", state["draft"])


builder = StateGraph(State)
for node in (write, check, send):
    builder.add_node(node)
builder.add_edge(START, "write")
builder.add_edge("write", "check")  # no edge leaves "check": its Command decides
builder.add_edge("send", END)

builder.compile().invoke({}, {"recursion_limit": 20})  # a safety net for loops that never end
