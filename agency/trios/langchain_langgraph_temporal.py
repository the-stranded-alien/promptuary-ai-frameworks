"""LangChain + LangGraph + Temporal: the partner agency's specialist, the map and the logbook."""

from typing import Any

from temporalio import workflow

with workflow.unsafe.imports_passed_through():
    from langgraph.graph import END, START, StateGraph
    from langgraph.runtime import Runtime

    from agency.brain import briefing
    from agency.domain import Assessment, Case, Outcome
    from agency.pairs.langgraph_temporal import ACTIVITY, follow_map
    from agency.solo import langchain_agent
    from agency.solo import langgraph_flow as flow
    from agency.solo.langgraph_flow import State

from temporalio.langgraph import graph


async def investigate_in_one_go(state: State, runtime: Runtime[Case]) -> State:
    """Design A. The plugin needs a plain function here: it rejects the agent object itself."""
    look = state.get("look", 0) + 1
    previous = Assessment(**state["form"]) if "form" in state else None
    form = await langchain_agent.investigate(runtime.context, look, previous)
    return {"look": look, "form": form.model_dump()}


async def investigate_step_by_step(state: State, runtime: Runtime[Case]) -> State:
    """Design B. Runs in the Workflow and calls the agent's own graph, step by step."""
    look = state.get("look", 0) + 1
    prompt = briefing(runtime.context, look, state.get("form"))
    answer: dict[str, Any] = await graph("specialist").compile().ainvoke(
        {"messages": [{"role": "user", "content": prompt}]}, context=runtime.context
    )
    form = answer["structured_response"]
    return {"look": look, "form": form if isinstance(form, dict) else form.model_dump()}


def build_specialist() -> StateGraph:
    """Experimental: open up create_agent and mark each of its nodes as an Activity.

    Neither step below is documented, so expect it to need care when you upgrade.
    """
    inner = langchain_agent.build_investigator(rules=[]).builder
    for node in inner.nodes.values():
        node.metadata = {**(node.metadata or {}), **ACTIVITY}
        node.runnable.func = None  # the plugin prefers the sync version, but our tools are async
    return inner


async def write_letter(state: State, runtime: Runtime[Case]) -> State:
    approved = state.get("approved", False)
    letter = await langchain_agent.write_letter(runtime.context, approved, ["redact_email"])
    return {"outcome": Outcome(approved=approved, letter=letter).model_dump()}


def build_graph(fine_grained: bool) -> StateGraph:
    g = StateGraph(State, context_schema=Case)
    if fine_grained:
        g.add_node("investigate", investigate_step_by_step, metadata={"execute_in": "workflow"})
    else:
        g.add_node("investigate", investigate_in_one_go, metadata=ACTIVITY)
    g.add_node("phone_boss", flow.phone_boss, metadata=ACTIVITY)
    g.add_node("boss_decision", flow.boss_decision, metadata=ACTIVITY)
    g.add_node("ship", flow.ship, metadata=ACTIVITY)
    g.add_node("write_letter", write_letter, metadata=ACTIVITY)

    g.add_edge(START, "investigate")
    g.add_conditional_edges("investigate", flow.after_investigate)
    g.add_edge("phone_boss", "boss_decision")
    g.add_conditional_edges("boss_decision", flow.after_boss)
    g.add_edge("ship", "write_letter")
    g.add_edge("write_letter", END)
    return g


@workflow.defn
class LangChainLangGraphTemporalWorkflow:
    def __init__(self) -> None:
        self.decision: bool | None = None

    @workflow.signal
    def boss_decides(self, approved: bool) -> None:
        self.decision = approved

    async def wait_for_boss(self) -> bool:
        await workflow.wait_condition(lambda: self.decision is not None)
        return self.decision

    @workflow.run
    async def run(self, case: Case) -> Outcome:
        design = "b" if case.settings.fine_grained else "a"
        return await follow_map(f"specialist_map_{design}", case, self.wait_for_boss)
