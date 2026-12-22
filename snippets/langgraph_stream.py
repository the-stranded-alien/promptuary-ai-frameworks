from typing import TypedDict

from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph


class State(TypedDict, total=False):
    total: int


def add_up(state: State):
    tell = get_stream_writer()
    for page in (1, 2):
        tell(f"reading page {page} of 2")  # progress for the user, not part of the state
    return {"total": 42}


builder = StateGraph(State)
builder.add_node(add_up)
builder.add_edge(START, "add_up")
builder.add_edge("add_up", END)

for mode, data in builder.compile().stream({}, stream_mode=["custom", "updates", "values"]):
    print(f"{mode:>7}:", data)
