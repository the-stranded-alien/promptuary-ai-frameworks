from typing import TypedDict

from langgraph.graph import END, START, StateGraph


class RefundState(TypedDict, total=False):  # the smaller graph has its own state
    euros: int
    receipt: str


def pay_back(state: RefundState):
    return {"receipt": f"R-{state['euros']}"}


refund = StateGraph(RefundState)
refund.add_node(pay_back)
refund.add_edge(START, "pay_back")
refund.add_edge("pay_back", END)
refund_graph = refund.compile()


class State(TypedDict, total=False):
    order: str
    reply: str


def refund_order(state: State):
    """The states differ, so translate on the way in and on the way out."""
    result = refund_graph.invoke({"euros": 20})
    return {"reply": f"{state['order']} is refunded, receipt {result['receipt']}"}


main = StateGraph(State)
main.add_node(refund_order)
main.add_edge(START, "refund_order")
main.add_edge("refund_order", END)

for path, change in main.compile().stream({"order": "A17"}, stream_mode="updates", subgraphs=True):
    print("inside the subgraph:" if path else "main graph:         ", change)
