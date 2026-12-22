"""Run the Temporal worker for stage 3."""
import asyncio
from temporalio.client import Client
from temporalio.worker import Worker
from pydantic_ai_harness.temporal import PydanticAIPlugin
from .workflow import VendorApprovalWorkflow


async def main():
    client = await Client.connect("localhost:7233", plugins=[PydanticAIPlugin()])
    async with Worker(client, task_queue="vendor-risk", workflows=[VendorApprovalWorkflow]):
        print("Worker listening on vendor-risk. Ctrl+C stops this worker; history remains in Temporal.")
        await asyncio.Event().wait()


if __name__ == "__main__": asyncio.run(main())
