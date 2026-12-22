from operator import add
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Send


class State(TypedDict):
    orders: list[str]
    checked: Annotated[list[str], add]  # many nodes write here at once
    report: str


def one_task_per_order(state: State):
    return [Send("check_order", {"order": order}) for order in state["orders"]]


def check_order(task: dict):  # receives only its own piece, not the whole state
    return {"checked": [f"{task['order']}: fine"]}


def write_report(state: State):
    return {"report": f"{len(state['checked'])} orders checked"}


builder = StateGraph(State)
builder.add_node(check_order)
builder.add_node(write_report)
builder.add_conditional_edges(START, one_task_per_order, ["check_order"])
builder.add_edge("check_order", "write_report")  # runs once, after all of them
builder.add_edge("write_report", END)

print(builder.compile().invoke({"orders": ["A17", "B99", "C03"], "checked": []}))
