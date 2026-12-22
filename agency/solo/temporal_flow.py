"""Temporal alone: ordinary-looking code that survives crashes. No AI model, no graph."""

from datetime import timedelta

from temporalio import activity, workflow
from temporalio.common import RetryPolicy

with workflow.unsafe.imports_passed_through():
    from agency import services
    from agency.domain import Assessment, Case, Outcome, Route, decide

STEP = {
    "start_to_close_timeout": timedelta(seconds=6),  # how long before a silent worker is given up on
    "retry_policy": RetryPolicy(initial_interval=timedelta(seconds=1), maximum_attempts=5),
}


# --- Activities: touch the outside world, may be retried ---


@activity.defn
async def inspect_home(case: Case) -> dict:
    return await services.inspect_home(case)


@activity.defn
async def check_references(case: Case) -> dict:
    return await services.check_references(case)


@activity.defn
async def search_registry(case: Case) -> dict:
    return await services.search_registry(case)


@activity.defn
async def visit_home(case: Case) -> dict:
    return await services.visit_home(case)


@activity.defn
async def phone_boss(case: Case) -> None:
    await services.phone_boss(case)


@activity.defn
async def ship_dragon(case: Case) -> str:
    return await services.ship_dragon(case)


@activity.defn
async def write_letter(case: Case, approved: bool) -> str:
    return await services.plain_letter(case, approved)


ACTIVITIES = [
    inspect_home, check_references, search_registry, visit_home, phone_boss, ship_dragon, write_letter,
]


# --- Workflow: decides what happens next, must be deterministic ---


@workflow.defn
class AdoptionWorkflow:
    def __init__(self) -> None:
        self.decision: bool | None = None

    @workflow.signal
    def boss_decides(self, approved: bool) -> None:
        self.decision = approved

    @workflow.run
    async def run(self, case: Case) -> Outcome:
        home = await workflow.execute_activity(inspect_home, case, **STEP)
        references = await workflow.execute_activity(check_references, case, **STEP)
        registry = await workflow.execute_activity(search_registry, case, **STEP)
        if not home["clear_view"]:
            home = await workflow.execute_activity(visit_home, case, **STEP)

        form = Assessment(
            fire_safety=home["fire_safety"],
            experience=references["experience"],
            missing_dragons=registry["missing_dragons"],
            confidence=0.9,
            summary="Filled in by the workflow",
        )

        route = decide(form)
        approved = route is Route.APPROVE
        if route is Route.ASK_BOSS:
            approved = await self.ask_boss(case)

        if approved:
            await workflow.execute_activity(ship_dragon, case, **STEP)
        letter = await workflow.execute_activity(write_letter, args=[case, approved], **STEP)
        return Outcome(approved=approved, letter=letter)

    async def ask_boss(self, case: Case) -> bool:
        while self.decision is None:
            await workflow.execute_activity(phone_boss, case, **STEP)
            try:
                # A durable timer. This could just as well be three days.
                await workflow.wait_condition(
                    lambda: self.decision is not None, timeout=timedelta(minutes=2)
                )
            except TimeoutError:
                workflow.logger.info("The boss is quiet. Phoning again.")
        return self.decision
