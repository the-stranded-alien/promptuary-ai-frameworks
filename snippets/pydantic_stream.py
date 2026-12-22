import asyncio

from pydantic_ai import Agent
from pydantic_ai.models.test import TestModel

agent = Agent(TestModel(custom_output_text="Your parcel left on Monday and arrives tomorrow."))


async def main():
    async with agent.run_stream("Where is my parcel?") as result:
        async for piece in result.stream_text(delta=True, debounce_by=None):
            print(repr(piece))
    print("Requests:", result.usage.requests)


asyncio.run(main())
