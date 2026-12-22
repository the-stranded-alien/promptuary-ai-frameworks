"""LangChain + Temporal: the whole agent run is one Activity.

Simple and reliable. The trade-off: if the worker dies halfway, the agent starts over.
"""

from datetime import timedelta

from temporalio import activity, workflow
from temporalio.common import RetryPolicy

with workflow.unsafe.imports_passed_through():
    from agency.domain import Assessment, Case, Outcome, Route, decide
    from agency.solo import langchain_agent
    from agency.solo.temporal_flow import STEP, phone_boss, ship_dragon

AGENT_RUN = {
    "start_to_close_timeout": timedelta(seconds=15),  # must cover the whole agent run
    "retry_policy": RetryPolicy(maximum_attempts=5),
}


@activity.defn
async def langchain_investigate(case: Case, look: int, previous: Assessment | None) -> Assessment:
    return await langchain_agent.investigate(case, look, previous)


@activity.defn
async def langchain_letter(case: Case, approved: bool) -> str:
    return await langchain_agent.write_letter(case, approved, ["redact_email"])


ACTIVITIES = [langchain_investigate, langchain_letter]


@workflow.defn
class LangChainTemporalWorkflow:
    def __init__(self) -> None:
        self.decision: bool | None = None

    @workflow.signal
    def boss_decides(self, approved: bool) -> None:
        self.decision = approved

    @workflow.run
    async def run(self, case: Case) -> Outcome:
        form = await workflow.execute_activity(
            langchain_investigate, args=[case, 1, None], **AGENT_RUN
        )
        route = decide(form)
        if route is Route.SECOND_LOOK:
            form = await workflow.execute_activity(
                langchain_investigate, args=[case, 2, form], **AGENT_RUN
            )
            route = decide(form, look=2)

        approved = route is Route.APPROVE
        if route is Route.ASK_BOSS:
            await workflow.execute_activity(phone_boss, case, **STEP)
            await workflow.wait_condition(lambda: self.decision is not None)
            approved = self.decision

        if approved:
            await workflow.execute_activity(ship_dragon, case, **STEP)
        letter = await workflow.execute_activity(
            langchain_letter, args=[case, approved], **AGENT_RUN
        )
        return Outcome(approved=approved, letter=letter)
