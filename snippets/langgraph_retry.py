from typing import TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import RetryPolicy

tries = 0


class PaymentTimeout(Exception):
    pass


class State(TypedDict, total=False):
    paid: bool


def check_payment(state):
    global tries
    tries += 1
    print("  try", tries)
    if tries < 3:
        raise PaymentTimeout
    return {"paid": True}


builder = StateGraph(State)
builder.add_node(
    "check_payment",
    check_payment,
    retry_policy=RetryPolicy(max_attempts=3, initial_interval=0.2),
)
builder.add_edge(START, "check_payment")
builder.add_edge("check_payment", END)

print(builder.compile().invoke({}))
