"""Every architecture must give the same answer to the same applicant."""

import asyncio
from contextlib import AsyncExitStack
from uuid import uuid4

import pytest

from agency import office, store
from agency.registry import ARCHITECTURES
from tests.helpers import answer, calls, finish, new_case, start, temporal_client, until


async def run(arch, applicant, boss=None, **settings):
    store.setup()
    client, queue = None, f"test-{uuid4().hex[:6]}"
    async with AsyncExitStack() as stack:
        if ARCHITECTURES[arch].kind == "temporal":
            client = await temporal_client()
            if client is None:
                pytest.skip("Temporal is not running")
            await stack.enter_async_context(office.build_worker(client, queue))
        desk = asyncio.create_task(office.answer_jobs())
        try:
            case = new_case(arch, applicant, **settings)
            await start(client, arch, case, queue)
            if boss is not None:
                await until(lambda: store.get_case(case.id)["status"] == "waiting", what="the boss to be phoned")
                await answer(client, arch, case, boss)
            return case, await finish(client, arch, case)
        finally:
            desk.cancel()


@pytest.mark.parametrize("arch", ARCHITECTURES)
@pytest.mark.parametrize(
    ("applicant", "boss", "approved"),
    [("greta", None, True), ("milo", True, True), ("milo", False, False), ("ash", None, False)],
)
async def test_same_answer_everywhere(arch, applicant, boss, approved):
    case, outcome = await run(arch, applicant, boss)
    assert outcome["approved"] is approved
    assert len(store.shipments(case.id)) == (1 if approved else 0)
    assert case.applicant.name in outcome["letter"]
    assert all(count == 1 for count in calls(case).values()), calls(case)
    assert ("visit_home" in calls(case)) is (applicant == "milo")


@pytest.mark.parametrize("arch", [a.id for a in ARCHITECTURES.values() if {"pydantic_ai", "langchain"} & {*a.frameworks}])
async def test_a_bad_form_is_sent_back(arch):
    case, outcome = await run(arch, "greta", bad_form=True)
    assert outcome["approved"]
    assert any(t["kind"] == "retry" for t in store.read_trace(case.id))


@pytest.mark.parametrize("arch", ["langchain", "ct", "cg", "cgt", "pcg", "pct", "pcgt"])
async def test_langchain_letters_are_redacted(arch):
    rules = ["redact_email"] if arch == "langchain" else []
    _, outcome = await run(arch, "greta", middleware=rules)
    assert "greta@" not in outcome["letter"] and "REDACTED" in outcome["letter"]


@pytest.mark.parametrize("arch", [a for a in ARCHITECTURES if a not in ("plain", "langchain", "pc")])
async def test_a_flaky_registry_is_survived(arch):
    case, outcome = await run(arch, "greta", flaky_registry=True)
    assert outcome["approved"]
    assert calls(case)["search_registry"] == 2


async def test_langchain_tool_retry_middleware():
    _, outcome = await run("langchain", "greta", flaky_registry=True, middleware=["tool_retry"])
    assert outcome["approved"]


async def test_call_limits_stop_a_runaway_agent():
    for arch, rules in (("pydantic_ai", []), ("langchain", ["call_limit"])):
        with pytest.raises(AssertionError, match="(?i)limit"):
            await run(arch, "greta", runaway=True, middleware=rules)


async def test_code_before_an_interrupt_runs_twice():
    case, _ = await run("langgraph", "milo", True, phone_in_same_node=True)
    assert calls(case)["phone_boss"] == 2


@pytest.mark.parametrize("arch", ["pgt", "cgt"])
async def test_fine_grained_design_gives_the_same_answer(arch):
    case, outcome = await run(arch, "milo", True, fine_grained=True)
    assert outcome["approved"]
    assert all(count == 1 for count in calls(case).values())
