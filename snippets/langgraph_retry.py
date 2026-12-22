from typing import TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import RetryPolicy

tries = 0


class RegistryTimeout(Exception):
    pass


class State(TypedDict, total=False):
    missing_dragons: int


def search_registry(state):
    global tries
    tries += 1
    print("  try", tries)
    if tries < 3:
        raise RegistryTimeout
    return {"missing_dragons": 0}


builder = StateGraph(State)
builder.add_node(
    "search_registry",
    search_registry,
    retry_policy=RetryPolicy(max_attempts=3, initial_interval=0.2),
)
builder.add_edge(START, "search_registry")
builder.add_edge("search_registry", END)

print(builder.compile().invoke({}))
