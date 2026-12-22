from typing import TypedDict

from langgraph.graph import END, START, StateGraph


class State(TypedDict):  # 1. what the graph remembers
    order: str
    total: int
    reply: str


def look_up(state: State):  # 2. nodes do the work, and return only what changed
    return {"total": 20 if state["order"] == "A17" else 900}


def refund(state: State):
    return {"reply": f"{state['order']} is refunded"}


def ask_manager(state: State):
    return {"reply": f"A manager will look at {state['order']}"}


def choose(state: State):  # 3. edges decide what comes next
    return "refund" if state["total"] <= 100 else "ask_manager"


builder = StateGraph(State)
builder.add_node(look_up)
builder.add_node(refund)
builder.add_node(ask_manager)
builder.add_edge(START, "look_up")
builder.add_conditional_edges("look_up", choose, ["refund", "ask_manager"])
builder.add_edge("refund", END)
builder.add_edge("ask_manager", END)
graph = builder.compile()

print(graph.invoke({"order": "A17"}))
print(graph.invoke({"order": "B99"}))
