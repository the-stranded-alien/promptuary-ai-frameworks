"""Pydantic AI + LangChain + Temporal: two agents called in order. No graph needed."""

from temporalio import workflow

with workflow.unsafe.imports_passed_through():
    from pydantic_ai_harness.temporal import PydanticAIWorkflow

    from agency.domain import Case, Outcome, Route, decide
    from agency.pairs.langchain_temporal import AGENT_RUN, langchain_letter
    from agency.pairs.pydantic_temporal import durable_clerk, investigate
    from agency.solo.temporal_flow import STEP, phone_boss, ship_dragon


@workflow.defn
class PydanticLangChainTemporalWorkflow(PydanticAIWorkflow):
    __pydantic_ai_agents__ = [durable_clerk]

    def __init__(self) -> None:
        self.decision: bool | None = None

    @workflow.signal
    def boss_decides(self, approved: bool) -> None:
        self.decision = approved

    @workflow.run
    async def run(self, case: Case) -> Outcome:
        # Agent one: Pydantic AI, recorded step by step.
        form = await investigate(case)
        route = decide(form)
        if route is Route.SECOND_LOOK:
            form = await investigate(case, look=2, previous=form)
            route = decide(form, look=2)

        approved = route is Route.APPROVE
        if route is Route.ASK_BOSS:
            await workflow.execute_activity(phone_boss, case, **STEP)
            await workflow.wait_condition(lambda: self.decision is not None)
            approved = self.decision

        if approved:
            await workflow.execute_activity(ship_dragon, case, **STEP)

        # Agent two: LangChain, recorded as one Activity.
        letter = await workflow.execute_activity(
            langchain_letter, args=[case, approved], **AGENT_RUN
        )
        return Outcome(approved=approved, letter=letter)
