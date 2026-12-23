import tempfile
from pathlib import Path

from pydantic_ai import Agent
from pydantic_ai.capabilities import LocalWorkspace
from pydantic_ai_harness import FileSystem, Shell

from agency.practice import call, pretend_model

shop = Path(tempfile.mkdtemp())  # an empty folder: the only place the agent may work in
(shop / "stock.csv").write_text("title,copies\nDune,3\nEmma,0\n")

model = pretend_model(
    call("read_file", path="stock.csv"),
    call("write_file", path="order.txt", content="Emma: order 5 copies\n"),
    call("run_command", command="cat order.txt"),
    call("read_file", path="/etc/hosts"),
    "Emma is sold out. I wrote an order for 5 copies.",
)
agent = Agent(model, capabilities=[LocalWorkspace(shop), FileSystem(), Shell(allowed_commands=["cat", "ls"])])

result = agent.run_sync("Look at the stock, and write an order for what is missing.")
for message in result.all_messages():
    for part in message.parts:
        if part.part_kind == "tool-call":
            print("Wants:", part.tool_name, part.args)
        elif part.part_kind in ("tool-return", "retry-prompt"):
            print("  gets:", str(part.content).strip().splitlines()[-1].split(";")[0].replace(str(shop.resolve()), "shop"))
print(result.output)
