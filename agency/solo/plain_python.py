"""No framework at all. Simple, readable, and fine until something goes wrong."""

from agency import services
from agency.domain import Assessment, Case, Outcome, Route, decide


async def run(case: Case) -> Outcome:
    home = await services.inspect_home(case)
    references = await services.check_references(case)
    registry = await services.search_registry(case)
    if not home["clear_view"]:
        home = await services.visit_home(case)

    form = Assessment(
        fire_safety=home["fire_safety"],
        experience=references["experience"],
        missing_dragons=registry["missing_dragons"],
        confidence=0.9,
        summary="Filled in by hand",
    )

    route = decide(form)
    approved = route is Route.APPROVE
    if route is Route.ASK_BOSS:
        await services.phone_boss(case)
        approved = await services.wait_for_boss(case)

    if approved:
        await services.ship_dragon(case)
    return Outcome(approved=approved, letter=await services.plain_letter(case, approved))
