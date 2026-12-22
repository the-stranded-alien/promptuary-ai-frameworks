"""Pydantic AI + LangGraph: the graph decides the order, the agent works in one node."""

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import RetryPolicy

from agency.domain import Assessment, Case
from agency.solo import langgraph_flow as flow
from agency.solo import pydantic_agent
from agency.solo.langgraph_flow import State


async def investigate(state: State, runtime: Runtime[Case]) -> State:
    look = state.get("look", 0) + 1
    previous = Assessment(**state["form"]) if "form" in state else None

    form = await pydantic_agent.investigate(runtime.context, look, previous)

    # The agent returns a typed object. Graph state gets plain data, which is easy to save.
    return {"look": look, "form": form.model_dump()}


def build_graph() -> StateGraph:
    graph = StateGraph(State, context_schema=Case)
    graph.add_node("investigate", investigate, retry_policy=RetryPolicy(max_attempts=3))
    graph.add_node("phone_boss", flow.phone_boss)
    graph.add_node("boss_decision", flow.boss_decision)
    graph.add_node("ship", flow.ship)
    graph.add_node("write_letter", flow.write_letter)

    graph.add_edge(START, "investigate")
    graph.add_conditional_edges("investigate", flow.after_investigate)
    graph.add_edge("phone_boss", "boss_decision")
    graph.add_conditional_edges("boss_decision", flow.after_boss)
    graph.add_edge("ship", "write_letter")
    graph.add_edge("write_letter", END)
    return graph
