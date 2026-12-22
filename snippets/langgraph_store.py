from dataclasses import dataclass
from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.store.memory import InMemoryStore


@dataclass
class Customer:
    id: str


class State(TypedDict, total=False):
    likes: str
    reply: str


def remember(state: State, runtime: Runtime[Customer]):
    shelf = ("customers", runtime.context.id)  # a namespace, like a folder
    if "likes" in state:
        runtime.store.put(shelf, "taste", {"likes": state["likes"]})
    known = runtime.store.get(shelf, "taste")
    return {"reply": f"You like {known.value['likes']}" if known else "We have not met"}


builder = StateGraph(State, context_schema=Customer)
builder.add_node(remember)
builder.add_edge(START, "remember")
builder.add_edge("remember", END)
graph = builder.compile(checkpointer=InMemorySaver(), store=InMemoryStore())


def visit(thread: str, customer: str, **state):
    config = {"configurable": {"thread_id": thread}}
    print(thread, customer, "->", graph.invoke(state, config, context=Customer(customer))["reply"])


visit("monday", "sam", likes="crime novels")
visit("friday", "sam")  # a new thread, but the same person
visit("friday-2", "kim")
