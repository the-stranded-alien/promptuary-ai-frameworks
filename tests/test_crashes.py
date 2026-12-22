"""Kill the real office process at awkward moments, then see what each design remembers."""

import os
import signal
import subprocess
import sys
import time

import pytest

from agency import store
from agency.registry import ARCHITECTURES
from tests.helpers import answer, calls, finish, new_case, start, temporal_client, until

TEMPORAL_ARCHS = [a.id for a in ARCHITECTURES.values() if a.kind == "temporal"]
GRAPH_ARCHS = [a.id for a in ARCHITECTURES.values() if a.kind == "graph"]


class Office:
    """A real, killable office process with its own task queue."""

    def __init__(self):
        self.queue = f"crash-{os.getpid()}-{time.time_ns()}"
        self.process = None

    def open(self):
        env = {**os.environ, "AGENCY_PACE": "0.15", "AGENCY_TASK_QUEUE": self.queue}
        self.process = subprocess.Popen([sys.executable, "-m", "agency.office"], env=env)

    def kill(self):
        self.process.send_signal(signal.SIGKILL)
        self.process.wait()

    async def crashed(self):
        await until(lambda: self.process.poll() is not None, what="the office to crash")


@pytest.fixture
def desk():
    store.setup()
    the_office = Office()
    the_office.open()
    yield the_office
    if the_office.process.poll() is None:
        the_office.kill()


async def needs_temporal():
    client = await temporal_client()
    if client is None:
        pytest.skip("Temporal is not running")
    return client


@pytest.mark.parametrize(
    ("arch", "fine"), [(a, False) for a in TEMPORAL_ARCHS] + [("pgt", True), ("cgt", True)]
)
async def test_temporal_continues_after_a_crash_mid_investigation(desk, arch, fine):
    client = await needs_temporal()
    case = new_case(arch, "greta", fine_grained=fine)
    await start(client, arch, case, desk.queue)
    await until(lambda: calls(case)["check_references"], what="the second check")
    desk.kill()
    desk.open()
    outcome = await finish(client, arch, case)
    assert outcome["approved"] and len(store.shipments(case.id)) == 1

    # Step by step designs keep finished steps. One-Activity designs start the agent again.
    keeps_steps = fine or arch in ("temporal", "pt", "pct", "pcgt")
    assert calls(case)["inspect_home"] == (1 if keeps_steps else 2)


@pytest.mark.parametrize("arch", TEMPORAL_ARCHS)
async def test_temporal_waits_for_the_boss_through_a_crash(desk, arch):
    client = await needs_temporal()
    case = new_case(arch, "milo")
    await start(client, arch, case, desk.queue)
    await until(lambda: store.get_case(case.id)["status"] == "waiting", what="the boss")
    desk.kill()
    await answer(client, arch, case, True)  # the boss answers while the office is dark
    desk.open()
    outcome = await finish(client, arch, case)
    assert outcome["approved"]
    assert calls(case)["inspect_home"] == 1


@pytest.mark.parametrize("arch", GRAPH_ARCHS)
async def test_a_graph_resumes_its_thread_after_a_crash(desk, arch):
    case = new_case(arch, "milo")
    store.add_job(case.id, "start")
    await until(lambda: store.get_case(case.id)["status"] == "waiting", what="the boss")
    desk.kill()
    desk.open()
    await answer(None, arch, case, True)
    outcome = await finish(None, arch, case)
    assert outcome["approved"]
    assert calls(case)["inspect_home"] == 1


async def test_a_graph_repeats_the_unfinished_node(desk):
    case = new_case("langgraph", "greta")
    store.add_job(case.id, "start")
    await until(lambda: calls(case)["check_references"], what="the second check")
    desk.kill()
    desk.open()
    store.add_job(case.id, "reopen")
    assert (await finish(None, "langgraph", case))["approved"]
    assert calls(case)["inspect_home"] == 2


@pytest.mark.parametrize(("safe", "dragons"), [(True, 1), (False, 2)])
@pytest.mark.parametrize("arch", ["temporal", "langgraph", "pcgt"])
async def test_a_crash_after_shipping(desk, arch, safe, dragons):
    client = await needs_temporal() if ARCHITECTURES[arch].kind == "temporal" else None
    case = new_case(arch, "greta", crash_after_shipping=True, idempotent_shipping=safe)
    await start(client, arch, case, desk.queue)
    await desk.crashed()
    desk.open()
    if arch == "langgraph":
        store.add_job(case.id, "reopen")
    await finish(client, arch, case)
    assert len(store.shipments(case.id)) == dragons


async def test_time_travel_reaches_a_different_ending(desk):
    from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

    case = new_case("langgraph", "milo")
    store.add_job(case.id, "start")
    await until(lambda: store.get_case(case.id)["status"] == "waiting", what="the boss")
    await answer(None, "langgraph", case, False)
    assert not (await finish(None, "langgraph", case))["approved"]

    async with AsyncSqliteSaver.from_conn_string(str(store.CHECKPOINTS)) as saver:
        app = ARCHITECTURES["langgraph"].load().build_graph().compile(checkpointer=saver)
        history = [s async for s in app.aget_state_history({"configurable": {"thread_id": case.id}})]
    before_boss = next(s for s in history if s.next == ("boss_decision",))
    store.update_case(case.id, decision=None, status="working")
    store.add_job(case.id, "rewind", checkpoint_id=before_boss.config["configurable"]["checkpoint_id"])
    await until(lambda: store.get_case(case.id)["status"] == "waiting", what="the boss again")
    await answer(None, "langgraph", case, True)
    assert (await finish(None, "langgraph", case))["approved"]
