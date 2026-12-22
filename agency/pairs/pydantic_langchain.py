"""Pydantic AI + LangChain: the clerk borrows a tool from LangChain's toolbox.

One agent loop (Pydantic AI). LangChain only supplies a tool.
"""

import asyncio

from langchain_core.tools import tool as langchain_tool
from pydantic_ai import Agent, UsageLimits
from pydantic_ai.ext.langchain import tool_from_langchain

from agency import services
from agency.brain import briefing, pydantic_ai_model
from agency.domain import Assessment, Case, Outcome, Route, decide
from agency.solo import pydantic_agent as solo


@langchain_tool
def search_registry() -> dict:
    """Search the registry for dragons this applicant has lost."""
    # Two things to know about borrowed tools: they do not receive ctx.deps, so this one looks up
    # the case itself, and the adapter calls them synchronously, so an async-only tool would fail.
    return asyncio.run(services.search_registry(services.current_case()))


clerk = Agent(
    pydantic_ai_model(),
    name="borrowing_clerk",
    deps_type=Case,
    output_type=Assessment,
    instructions="Investigate the applicant with your tools, then fill in the assessment form.",
    tools=[
        solo.inspect_home,
        solo.check_references,
        solo.visit_home,
        tool_from_langchain(search_registry),  # the only new line that matters
    ],
)


async def investigate(case: Case, look: int = 1, previous: Assessment | None = None) -> Assessment:
    known = previous.model_dump() if previous else None
    result = await clerk.run(
        briefing(case, look, known), deps=case, usage_limits=UsageLimits(request_limit=8)
    )
    return result.output


async def run(case: Case) -> Outcome:
    form = await investigate(case)
    route = decide(form)
    if route is Route.SECOND_LOOK:
        form = await investigate(case, look=2, previous=form)
        route = decide(form, look=2)

    approved = route is Route.APPROVE
    if route is Route.ASK_BOSS:
        await services.phone_boss(case)
        approved = await services.wait_for_boss(case)

    if approved:
        await services.ship_dragon(case)
    return Outcome(approved=approved, letter=await services.plain_letter(case, approved))
