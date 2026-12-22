"""Pydantic AI alone: a typed agent does the investigating, plain Python does the rest."""

from pydantic_ai import Agent, ModelRetry, RunContext, UsageLimits

from agency import services
from agency.brain import briefing, pydantic_ai_model
from agency.domain import Assessment, Case, Outcome, Route, decide

clerk = Agent(
    pydantic_ai_model(),
    name="clerk",
    deps_type=Case,  # what every tool receives through ctx.deps
    output_type=Assessment,  # what the run must return, checked by Pydantic
    instructions="Investigate the applicant with your tools, then fill in the assessment form.",
)


@clerk.tool
async def inspect_home(ctx: RunContext[Case]) -> dict:
    """Look at the applicant's home and rate its fire safety."""
    return await services.inspect_home(ctx.deps)


@clerk.tool
async def check_references(ctx: RunContext[Case]) -> dict:
    """Ask the references about the applicant's experience with dragons."""
    return await services.check_references(ctx.deps)


@clerk.tool(retries=2)
async def search_registry(ctx: RunContext[Case]) -> dict:
    """Search the registry for dragons this applicant has lost."""
    try:
        return await services.search_registry(ctx.deps)
    except services.RegistryTimeout as error:
        raise ModelRetry("The registry timed out. Please try again.") from error


@clerk.tool
async def visit_home(ctx: RunContext[Case]) -> dict:
    """Visit the home in person. Only for a second look."""
    return await services.visit_home(ctx.deps)


async def investigate(case: Case, look: int = 1, previous: Assessment | None = None) -> Assessment:
    known = previous.model_dump() if previous else None
    result = await clerk.run(
        briefing(case, look, known),
        deps=case,
        usage_limits=UsageLimits(request_limit=8),
    )
    return result.output  # an Assessment, not a string


async def run(case: Case) -> Outcome:
    form = await investigate(case)
    route = decide(form)
    if route is Route.SECOND_LOOK:
        form = await investigate(case, look=2, previous=form)
        route = decide(form, look=2)

    approved = route is Route.APPROVE
    if route is Route.ASK_BOSS:
        await services.phone_boss(case)
        approved = await services.wait_for_boss(case)  # held in memory: a crash loses it

    if approved:
        await services.ship_dragon(case)
    return Outcome(approved=approved, letter=await services.plain_letter(case, approved))
