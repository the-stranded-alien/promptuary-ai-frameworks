"""LangChain + LangGraph: the agent is itself a graph, so it drops straight into a bigger one."""

from typing import Annotated, Any

from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.runtime import Runtime
from langgraph.types import RetryPolicy

from agency.brain import briefing
from agency.domain import Case, Outcome
from agency.solo import langgraph_flow as flow
from agency.solo.langchain_agent import build_investigator
from agency.solo.langchain_agent import write_letter as langchain_letter


class State(flow.State, total=False):
    # Same key names as create_agent's own state, so data passes in and out by itself.
    messages: Annotated[list, add_messages]
    structured_response: Any


async def brief(state: State, runtime: Runtime[Case]) -> State:
    """Give the agent its instructions for this look."""
    look = state.get("look", 0) + 1
    prompt = briefing(runtime.context, look, state.get("form"))
    return {"look": look, "messages": [{"role": "user", "content": prompt}]}


async def file_form(state: State) -> State:
    """Copy the agent's typed answer into our own state, as plain data."""
    return {"form": state["structured_response"].model_dump()}


async def write_letter(state: State, runtime: Runtime[Case]) -> State:
    approved = state.get("approved", False)
    letter = await langchain_letter(runtime.context, approved, ["redact_email"])
    return {"outcome": Outcome(approved=approved, letter=letter).model_dump()}


def next_step(state: State) -> str:
    step = flow.after_investigate(state)
    return "brief" if step == "investigate" else step


def build_graph() -> StateGraph:
    graph = StateGraph(State, context_schema=Case)
    graph.add_node("brief", brief)
    graph.add_node(  # a whole agent, as one node
        "investigate", build_investigator(rules=[]), retry_policy=RetryPolicy(max_attempts=3)
    )
    graph.add_node("file_form", file_form)
    graph.add_node("phone_boss", flow.phone_boss)
    graph.add_node("boss_decision", flow.boss_decision)
    graph.add_node("ship", flow.ship)
    graph.add_node("write_letter", write_letter)

    graph.add_edge(START, "brief")
    graph.add_edge("brief", "investigate")
    graph.add_edge("investigate", "file_form")
    graph.add_conditional_edges("file_form", next_step, ["brief", "phone_boss", "ship", "write_letter"])
    graph.add_edge("phone_boss", "boss_decision")
    graph.add_conditional_edges("boss_decision", flow.after_boss)
    graph.add_edge("ship", "write_letter")
    graph.add_edge("write_letter", END)
    return graph
