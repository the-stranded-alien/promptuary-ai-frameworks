"""Writes web/static/data, so that web/static can be published on any static host.

The examples are run once and their output is saved, for readers who have no backend.
"""

import asyncio
import json
import sys

from web import server

DATA = server.STATIC / "data"


async def main() -> int:
    content = server.snippets()
    # A few at a time: some of the examples start their own server.
    limit = asyncio.Semaphore(4)

    async def record(name: str) -> bool:
        async with limit:
            result = await server.run_snippet(name)
        if result["ok"]:
            content[name]["output"] = result["output"]
        else:
            print(f"{name} failed, is Temporal running?\n{result['output'][-600:]}", file=sys.stderr)
        return result["ok"]

    worked = await asyncio.gather(*map(record, content))
    if not all(worked):
        return 1
    DATA.mkdir(exist_ok=True)
    (DATA / "course.json").write_text(json.dumps(server.course(), indent=1) + "\n")
    (DATA / "snippets.json").write_text(json.dumps(content, indent=1) + "\n")
    print(f"Ready to publish: {server.STATIC.relative_to(server.ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
