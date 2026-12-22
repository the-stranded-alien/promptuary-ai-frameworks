"""The outside world: home inspectors, references, the dragon registry, shipping.

These stand in for real APIs. They are slow, they sometimes fail, and each call is
written down, so after a crash you can count exactly which calls were made twice.
"""

import asyncio
import os
import signal
from contextvars import ContextVar
from uuid import uuid4

from temporalio import activity

from agency import store
from agency.domain import Case
from agency.registry import ARCHITECTURES

SECONDS_PER_CALL = float(os.environ.get("AGENCY_PACE", "0.8"))

_case_id: ContextVar[str] = ContextVar("case_id")


class RegistryTimeout(Exception):
    """The dragon registry did not answer in time."""


def set_case(case_id: str) -> None:
    _case_id.set(case_id)


def current_case_id() -> str:
    """Which case is being worked on, inside or outside Temporal."""
    if activity.in_activity():
        return activity.info().workflow_id
    return _case_id.get("no-case")


def current_case() -> Case:
    return Case(**store.get_case(current_case_id())["body"])


async def _call(case: Case, name: str, title: str, stage: str = "investigate") -> None:
    store.trace(case.id, "tool", "call", title, stage=stage, key=name)
    await asyncio.sleep(SECONDS_PER_CALL)


# --- checks an agent can make --------------------------------------------------------------


async def inspect_home(case: Case) -> dict:
    await _call(case, "inspect_home", f"Inspecting the home: {case.applicant.home}")
    return {
        "home": case.applicant.home,
        "fire_safety": 5 if case.applicant.home_is_unclear else case.applicant.fire_safety,
        "clear_view": not case.applicant.home_is_unclear,
    }


async def check_references(case: Case) -> dict:
    await _call(case, "check_references", "Phoning the references")
    return {"experience": case.applicant.experience}


async def search_registry(case: Case) -> dict:
    await _call(case, "search_registry", "Searching the dragon registry")
    if case.settings.flaky_registry and store.fire_once(case.id, "flaky_registry"):
        store.trace(case.id, "tool", "error", "The registry timed out", stage="investigate")
        raise RegistryTimeout("The dragon registry timed out")
    return {"missing_dragons": case.applicant.missing_dragons}


async def visit_home(case: Case) -> dict:
    await _call(case, "visit_home", "Visiting the home in person")
    return {"fire_safety": case.applicant.fire_safety, "clear_view": True}


# --- actions that change the world ---------------------------------------------------------


async def phone_boss(case: Case) -> None:
    await _call(case, "phone_boss", "Phoning the boss for a decision", stage="ask_boss")
    record = store.get_case(case.id)
    # A LangGraph case is only ready for an answer once interrupt() has paused it. The office marks that.
    if record["decision"] is None and ARCHITECTURES[record["arch"]].kind != "graph":
        store.update_case(case.id, status="waiting")


async def ship_dragon(case: Case) -> str:
    """Send one dragon. The idempotency key is what stops a retry from sending a second one."""
    await _call(case, "ship_dragon", "Packing one dragon for shipping", stage="ship")
    key = case.id if case.settings.idempotent_shipping else f"{case.id}-{uuid4().hex[:6]}"
    is_new = store.ship(case.id, key)
    title = "A dragon left the building" if is_new else "Already shipped with this key, nothing sent"
    store.trace(case.id, "tool", "shipped" if is_new else "deduplicated", title, stage="ship", shipping_key=key)

    if case.settings.crash_after_shipping and store.fire_once(case.id, "crash_after_shipping"):
        store.trace(case.id, "office", "crash", "Power cut, right after shipping", stage="ship")
        os.kill(os.getpid(), signal.SIGKILL)  # A real crash: nothing after this line runs.
    return key


async def plain_letter(case: Case, approved: bool) -> str:
    await _call(case, "write_letter", "Filling in the standard letter", stage="letter")
    if approved:
        return f"Dear {case.applicant.name}, your dragon is on its way. Please open a window."
    return f"Dear {case.applicant.name}, we cannot place a dragon with you at this time."


async def wait_for_boss(case: Case) -> bool:
    """Wait inside this process. If the process dies, so does the waiting."""
    while (decision := store.get_case(case.id)["decision"]) is None:
        await asyncio.sleep(0.2)
    return bool(decision)
