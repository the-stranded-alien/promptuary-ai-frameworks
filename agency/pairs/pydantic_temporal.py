"""Pydantic AI + Temporal: every thought and every tool call is written in the logbook."""

from datetime import timedelta

from temporalio import workflow
from temporalio.common import RetryPolicy

with workflow.unsafe.imports_passed_through():
    from pydantic_ai import Agent, RunContext, UsageLimits
    from pydantic_ai_harness.temporal import PydanticAIWorkflow, TemporalDurability

    from agency import services
    from agency.brain import briefing, pydantic_ai_model
    from agency.domain import Assessment, Case, Outcome, Route, decide
    from agency.solo.temporal_flow import STEP, phone_boss, ship_dragon, write_letter

durable_clerk = Agent(
    pydantic_ai_model(),
    name="durable_clerk",  # becomes part of the Activity names, so keep it stable
    deps_type=Case,
    output_type=Assessment,
    instructions="Investigate the applicant with your tools, then fill in the assessment form.",
    capabilities=[
        TemporalDurability(  # the line that makes the agent durable
            activity_config={
                "start_to_close_timeout": timedelta(seconds=30),
                "heartbeat_timeout": timedelta(seconds=4),  # notice a dead worker quickly
                "retry_policy": RetryPolicy(maximum_attempts=5),
            }
        )
    ],
)


@durable_clerk.tool
async def inspect_home(ctx: RunContext[Case]) -> dict:
    """Look at the applicant's home and rate its fire safety."""
    return await services.inspect_home(ctx.deps)


@durable_clerk.tool
async def check_references(ctx: RunContext[Case]) -> dict:
    """Ask the references about the applicant's experience with dragons."""
    return await services.check_references(ctx.deps)


@durable_clerk.tool
async def search_registry(ctx: RunContext[Case]) -> dict:
    """Search the registry for dragons this applicant has lost."""
    return await services.search_registry(ctx.deps)  # no retry code: Temporal does it


@durable_clerk.tool
async def visit_home(ctx: RunContext[Case]) -> dict:
    """Visit the home in person. Only for a second look."""
    return await services.visit_home(ctx.deps)


async def investigate(case: Case, look: int = 1, previous: Assessment | None = None) -> Assessment:
    known = previous.model_dump() if previous else None
    result = await durable_clerk.run(
        briefing(case, look, known), deps=case, usage_limits=UsageLimits(request_limit=8)
    )
    return result.output


@workflow.defn
class PydanticTemporalWorkflow(PydanticAIWorkflow):
    __pydantic_ai_agents__ = [durable_clerk]

    def __init__(self) -> None:
        self.decision: bool | None = None

    @workflow.signal
    def boss_decides(self, approved: bool) -> None:
        self.decision = approved

    @workflow.run
    async def run(self, case: Case) -> Outcome:
        form = await investigate(case)  # looks like a normal agent run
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
        letter = await workflow.execute_activity(write_letter, args=[case, approved], **STEP)
        return Outcome(approved=approved, letter=letter)
