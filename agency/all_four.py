"""All four: Pydantic AI investigates, LangChain writes the letter, LangGraph picks the steps, Temporal records them."""

from temporalio import workflow

with workflow.unsafe.imports_passed_through():
    from langgraph.graph import END, START, StateGraph
    from pydantic_ai_harness.temporal import PydanticAIWorkflow

    from agency.domain import Case, Outcome
    from agency.pairs.langgraph_temporal import ACTIVITY, follow_map
    from agency.pairs.pydantic_temporal import durable_clerk
    from agency.solo import langgraph_flow as flow
    from agency.solo.langgraph_flow import State
    from agency.trios.langchain_langgraph_temporal import write_letter
    from agency.trios.pydantic_langgraph_temporal import investigate


def build_graph() -> StateGraph:
    g = StateGraph(State, context_schema=Case)

    # Pydantic AI: runs in the Workflow, so each of its steps becomes an Activity.
    g.add_node("investigate", investigate, metadata={"execute_in": "workflow"})

    # LangChain: one short agent run, so one Activity is enough.
    g.add_node("write_letter", write_letter, metadata=ACTIVITY)

    # Everything else is ordinary work in an Activity.
    g.add_node("phone_boss", flow.phone_boss, metadata=ACTIVITY)
    g.add_node("boss_decision", flow.boss_decision, metadata=ACTIVITY)
    g.add_node("ship", flow.ship, metadata=ACTIVITY)

    g.add_edge(START, "investigate")
    g.add_conditional_edges("investigate", flow.after_investigate)
    g.add_edge("phone_boss", "boss_decision")
    g.add_conditional_edges("boss_decision", flow.after_boss)
    g.add_edge("ship", "write_letter")
    g.add_edge("write_letter", END)
    return g


@workflow.defn
class AllFourWorkflow(PydanticAIWorkflow):
    __pydantic_ai_agents__ = [durable_clerk]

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
        return await follow_map("all_four", case, self.wait_for_boss)
