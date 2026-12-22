from typing import TypedDict

from langgraph.graph import END, START, StateGraph


class State(TypedDict):  # 1. what the graph remembers
    name: str
    fire_safety: int
    letter: str


def inspect(state: State):  # 2. nodes do the work, and return only what changed
    return {"fire_safety": 9 if state["name"] == "Greta" else 2}


def accept(state: State):
    return {"letter": f"Welcome, {state['name']}!"}


def decline(state: State):
    return {"letter": f"Sorry, {state['name']}."}


def choose(state: State):  # 3. edges decide what comes next
    return "accept" if state["fire_safety"] >= 7 else "decline"


builder = StateGraph(State)
builder.add_node(inspect)
builder.add_node(accept)
builder.add_node(decline)
builder.add_edge(START, "inspect")
builder.add_conditional_edges("inspect", choose, ["accept", "decline"])
builder.add_edge("accept", END)
builder.add_edge("decline", END)
graph = builder.compile()

print(graph.invoke({"name": "Greta"}))
print(graph.invoke({"name": "Baron Ash"}))
