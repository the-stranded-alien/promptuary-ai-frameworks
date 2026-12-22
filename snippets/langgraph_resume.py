from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph


class State(TypedDict, total=False):
    paid: bool
    sent: bool


working = False


def take_payment(state: State):
    print("  take_payment runs")
    return {"paid": True}


def send_parcel(state: State):
    print("  send_parcel runs")
    if not working:
        raise ConnectionError("The post office is closed")
    return {"sent": True}


builder = StateGraph(State)
builder.add_node(take_payment)
builder.add_node(send_parcel)
builder.add_edge(START, "take_payment")
builder.add_edge("take_payment", "send_parcel")
builder.add_edge("send_parcel", END)
graph = builder.compile(checkpointer=InMemorySaver())
config = {"configurable": {"thread_id": "A17"}}

print("First run")
try:
    graph.invoke({}, config)
except ConnectionError as error:
    print("  failed:", error)

saved = graph.get_state(config)
print("Saved:", saved.values, "| next:", saved.next)

working = True
print("Same thread, with None as the input")
print(" ", graph.invoke(None, config))
