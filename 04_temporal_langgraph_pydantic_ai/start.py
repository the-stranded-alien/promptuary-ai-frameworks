"""Start the three-layer workflow; the UI prints the ID for later review."""
import asyncio
import uuid
from temporalio.client import Client
from .workflow import DurableGraphApprovalWorkflow


async def main():
    client = await Client.connect("localhost:7233")
    handle = await client.start_workflow(
        DurableGraphApprovalWorkflow.run,
        args=["Amber Identity", 2_400_000, f"stage4-{uuid.uuid4()}", 36, "sensitive", "mission_critical", "financial"],
        id=f"vendor-graph-{uuid.uuid4()}", task_queue="vendor-graph",
    )
    print(f"Started {handle.id}. Signal it with: python -m 04_temporal_langgraph_pydantic_ai.approve {handle.id} yes")


if __name__ == "__main__": asyncio.run(main())
