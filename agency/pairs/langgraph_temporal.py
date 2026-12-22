"""LangGraph + Temporal: the same map, but every stop is recorded in the logbook.

Uses Temporal's official LangGraph plugin. Each node says where it runs.
"""

from datetime import timedelta

from temporalio import workflow
from temporalio.common import RetryPolicy

with workflow.unsafe.imports_passed_through():
    from langgraph.checkpoint.memory import InMemorySaver
    from langgraph.graph import END, START, StateGraph
    from langgraph.types import Command

    from agency.domain import Case, Outcome
    from agency.solo import langgraph_flow as flow

from temporalio.langgraph import graph

ACTIVITY = {
    "execute_in": "activity",  # it touches the outside world
    "start_to_close_timeout": timedelta(seconds=15),
    "retry_policy": RetryPolicy(maximum_attempts=5),  # replaces LangGraph's own retry_policy
}


def build_graph() -> StateGraph:
    g = StateGraph(flow.State, context_schema=Case)
    g.add_node("investigate", flow.investigate, metadata=ACTIVITY)
    g.add_node("phone_boss", flow.phone_boss, metadata=ACTIVITY)
    g.add_node("boss_decision", flow.boss_decision, metadata=ACTIVITY)
    g.add_node("ship", flow.ship, metadata=ACTIVITY)
    g.add_node("write_letter", flow.write_letter, metadata=ACTIVITY)

    g.add_edge(START, "investigate")
    g.add_conditional_edges("investigate", flow.after_investigate)
    g.add_edge("phone_boss", "boss_decision")
    g.add_conditional_edges("boss_decision", flow.after_boss)
    g.add_edge("ship", "write_letter")
    g.add_edge("write_letter", END)
    return g


async def follow_map(name: str, case: Case, wait_for_boss) -> Outcome:
    """Run a graph inside a Workflow, answering its interrupt with a Temporal Signal."""
    # In memory is enough: Temporal rebuilds it by replaying the Event History.
    app = graph(name).compile(checkpointer=InMemorySaver())
    config = {"configurable": {"thread_id": case.id}}

    state = await app.ainvoke({"look": 0}, config, context=case)
    if "__interrupt__" in state:
        approved = await wait_for_boss()
        state = await app.ainvoke(Command(resume=approved), config, context=case)
    return Outcome(**state["outcome"])


@workflow.defn
class LangGraphTemporalWorkflow:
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
        return await follow_map("langgraph_temporal", case, self.wait_for_boss)
