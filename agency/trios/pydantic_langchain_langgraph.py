"""Pydantic AI + LangChain + LangGraph: two agents with different jobs, in one graph."""

from langgraph.graph import END, START, StateGraph
from langgraph.types import RetryPolicy

from agency.domain import Case
from agency.pairs.langchain_langgraph import write_letter  # LangChain writes, email redacted
from agency.pairs.pydantic_langgraph import investigate  # Pydantic AI investigates
from agency.solo import langgraph_flow as flow
from agency.solo.langgraph_flow import State


def build_graph() -> StateGraph:
    graph = StateGraph(State, context_schema=Case)
    graph.add_node("investigate", investigate, retry_policy=RetryPolicy(max_attempts=3))
    graph.add_node("phone_boss", flow.phone_boss)
    graph.add_node("boss_decision", flow.boss_decision)
    graph.add_node("ship", flow.ship)
    graph.add_node("write_letter", write_letter)

    graph.add_edge(START, "investigate")
    graph.add_conditional_edges("investigate", flow.after_investigate)
    graph.add_edge("phone_boss", "boss_decision")
    graph.add_conditional_edges("boss_decision", flow.after_boss)
    graph.add_edge("ship", "write_letter")
    graph.add_edge("write_letter", END)
    return graph
