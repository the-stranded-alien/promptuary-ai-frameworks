"""Pydantic AI + LangGraph + Temporal: a typed agent inside a durable graph.

Two versions of the same graph. The only difference is where the agent's node runs.
"""

from temporalio import workflow

with workflow.unsafe.imports_passed_through():
    from langgraph.graph import END, START, StateGraph
    from langgraph.runtime import Runtime
    from pydantic_ai_harness.temporal import PydanticAIWorkflow

    from agency.domain import Assessment, Case, Outcome
    from agency.pairs import pydantic_temporal
    from agency.pairs.langgraph_temporal import ACTIVITY, follow_map
    from agency.solo import langgraph_flow as flow
    from agency.solo.langgraph_flow import State


async def investigate(state: State, runtime: Runtime[Case]) -> State:
    look = state.get("look", 0) + 1
    previous = Assessment(**state["form"]) if "form" in state else None
    form = await pydantic_temporal.investigate(runtime.context, look, previous)
    return {"look": look, "form": form.model_dump()}


def build_graph(fine_grained: bool) -> StateGraph:
    # Design A: the node is an Activity. The whole agent run is one entry in the Event History.
    # Design B: the node runs in the Workflow. TemporalDurability then records each model
    #           request and tool call as its own Activity.
    agent_node = {"execute_in": "workflow"} if fine_grained else ACTIVITY

    g = StateGraph(State, context_schema=Case)
    g.add_node("investigate", investigate, metadata=agent_node)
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


@workflow.defn
class PydanticLangGraphTemporalWorkflow(PydanticAIWorkflow):
    __pydantic_ai_agents__ = [pydantic_temporal.durable_clerk]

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
        return await follow_map(f"clerk_map_{design}", case, self.wait_for_boss)
