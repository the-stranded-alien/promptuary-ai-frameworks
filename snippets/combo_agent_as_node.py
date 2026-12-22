from langchain.agents import create_agent
from langgraph.graph import END, START, MessagesState, StateGraph

from agency.practice import pretend_chat_model

specialist = create_agent(
    pretend_chat_model("Dear Greta, your dragon is on its way."), name="specialist"
)


def stamp(state: MessagesState):
    """An ordinary step after the agent."""
    return {"messages": [{"role": "ai", "content": state["messages"][-1].text + " [STAMPED]"}]}


builder = StateGraph(MessagesState)
builder.add_node("specialist", specialist)  # the agent object goes straight in
builder.add_node("stamp", stamp)
builder.add_edge(START, "specialist")
builder.add_edge("specialist", "stamp")
builder.add_edge("stamp", END)
graph = builder.compile()

print(
    graph.invoke({"messages": [{"role": "user", "content": "Write to Greta"}]})["messages"][-1].text
)
print("Nodes, looking inside the agent:")
for name in graph.get_graph(xray=True).nodes:
    print("  ", name)
