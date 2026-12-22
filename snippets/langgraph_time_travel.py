from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph


class State(TypedDict, total=False):
    name: str
    tone: str
    letter: str


def pick_tone(state):
    return {"tone": "formal"}


def write_letter(state):
    return {"letter": f"A {state['tone']} letter for {state['name']}"}


builder = StateGraph(State)
builder.add_node(pick_tone)
builder.add_node(write_letter)
builder.add_edge(START, "pick_tone")
builder.add_edge("pick_tone", "write_letter")
builder.add_edge("write_letter", END)
graph = builder.compile(checkpointer=InMemorySaver())

config = {"configurable": {"thread_id": "letter-1"}}
print("Original:", graph.invoke({"name": "Sam"}, config)["letter"])

# Every step is still there, newest first.
for snapshot in graph.get_state_history(config):
    print("  checkpoint, next =", snapshot.next or "finished")

# Go back to just before the letter, change one thing, and carry on from there.
before = next(s for s in graph.get_state_history(config) if s.next == ("write_letter",))
fork = graph.update_state(before.config, {"tone": "friendly"})
print("Rewritten:", graph.invoke(None, fork)["letter"])
