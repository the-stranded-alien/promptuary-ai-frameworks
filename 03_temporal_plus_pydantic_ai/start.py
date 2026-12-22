"""Start one vendor approval workflow; use approve.py from another terminal for HITL."""
import asyncio
import uuid
from temporalio.client import Client
from .workflow import VendorApprovalWorkflow


async def main():
    client = await Client.connect("localhost:7233")
    handle = await client.start_workflow(
        VendorApprovalWorkflow.run,
        args=["Amber Identity", 2_400_000, 36, "sensitive", "mission_critical", "financial"],
        id=f"vendor-{uuid.uuid4()}", task_queue="vendor-risk",
    )
    print(f"Started {handle.id}. Open http://localhost:8080 and run: python -m 03_temporal_plus_pydantic_ai.approve {handle.id} yes")


if __name__ == "__main__": asyncio.run(main())
