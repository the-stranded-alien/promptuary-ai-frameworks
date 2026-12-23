"""One agent with a plan, a helper, saved steps and an approval. It runs in three separate programs."""

import asyncio
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from pydantic import BaseModel
from pydantic_ai import Agent, ConversationTypeAdapter, DeferredToolRequests, DeferredToolResults
from pydantic_ai_harness import Planning, StepPersistence, SubAgent, SubAgents
from pydantic_ai_harness.step_persistence import SqliteStepStore, continue_run

from agency.practice import call, pretend_model


class Refund(BaseModel):
    order: str
    euros: int


def build(folder: Path, dies: bool):
    store = SqliteStepStore(database=folder / "steps.db")
    judge = Agent(pretend_model("The spine is broken. Real damage."), name="photo_judge", description="Judges photos")
    model = pretend_model(
        call("write_plan", items=[{"content": "judge the photo"}, {"content": "refund"}]),
        call("delegate_task", agent_name="photo_judge", task="Is the book in photo 7 damaged?"),
        call("find_price", order="B99"),
        call("refund", order="B99", euros=900),
        call("final_result", order="B99", euros=900),
    )
    agent = Agent(
        model,
        name="desk",
        output_type=[Refund, DeferredToolRequests],
        capabilities=[Planning(), SubAgents([SubAgent(judge)]), StepPersistence(store, agent_name="desk")],
    )

    @agent.tool_plain
    def find_price(order: str) -> int:
        if dies:
            print("  the computer dies while looking up the price", flush=True)
            os._exit(1)
        print("  find_price: 900 euros")
        return 900

    @agent.tool_plain(requires_approval=True)
    def refund(order: str, euros: int) -> str:
        print(f"  PAYING {euros} euros")
        return "paid"

    return agent, store


async def program(number: int, folder: Path):
    agent, store = build(folder, dies=number == 1)
    saved = folder / "conversation.json"
    if number == 1:
        await agent.run("Dune (order B99) arrived broken, see photo 7.", conversation_id="B99")
    if number == 2:  # find the run that stopped, and go on from its last saved step
        last = (await store.list_runs(conversation_id="B99"))[-1]
        history = await continue_run(store, run_id=last.run_id)
        print("  steps found in the database:", len(history), "messages")
        result = await agent.run(message_history=history, conversation_id="B99")
        print("  waits for a person:", result.output.approvals[0].tool_name)
        saved.write_bytes(ConversationTypeAdapter.dump_json(result.conversation))
    if number == 3:  # perhaps a week later: the manager said yes
        talk = ConversationTypeAdapter.validate_json(saved.read_bytes())
        yes = {c.tool_call_id: True for c in talk.deferred_tool_requests.approvals}
        result = await agent.run(conversation=talk, deferred_tool_results=DeferredToolResults(approvals=yes))
        print("  finished:", repr(result.output))


if len(sys.argv) > 1:
    asyncio.run(program(int(sys.argv[1]), Path(sys.argv[2])))
else:
    with tempfile.TemporaryDirectory() as folder:
        for number in (1, 2, 3):
            print(f"Program {number}", flush=True)
            subprocess.run([sys.executable, __file__, str(number), folder])
