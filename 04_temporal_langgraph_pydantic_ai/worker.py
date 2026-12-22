"""Run the outer Temporal worker for stage 4."""
import asyncio
from temporalio.client import Client
from temporalio.worker import Worker
from .workflow import DurableGraphApprovalWorkflow, execute_vendor_graph


async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="vendor-graph", workflows=[DurableGraphApprovalWorkflow], activities=[execute_vendor_graph]):
        print("Worker listening on vendor-graph. Ctrl+C stops this worker.")
        await asyncio.Event().wait()


if __name__ == "__main__": asyncio.run(main())
