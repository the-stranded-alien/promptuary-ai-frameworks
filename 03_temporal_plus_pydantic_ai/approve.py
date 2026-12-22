"""Send a human approval signal: python -m 03_temporal_plus_pydantic_ai.approve ID yes|no"""
import asyncio
import sys
from temporalio.client import Client
from .workflow import VendorApprovalWorkflow


async def main():
    if len(sys.argv) != 3 or sys.argv[2].lower() not in {"yes", "no"}:
        raise SystemExit("usage: python -m 03_temporal_plus_pydantic_ai.approve WORKFLOW_ID yes|no")
    client = await Client.connect("localhost:7233")
    await client.get_workflow_handle(sys.argv[1]).signal(VendorApprovalWorkflow.approval, sys.argv[2].lower() == "yes")
    print("Approval signal recorded.")


if __name__ == "__main__": asyncio.run(main())
