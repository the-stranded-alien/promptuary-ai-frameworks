"""Stage 3 teaching entry point; actual Temporal class lives in a valid module name."""
from orchestration.temporal_agent_workflow import (
    VendorApprovalWorkflow,
    agent,
    inspect_identity,
    inspect_financials,
    screen_compliance,
    review_security,
    review_privacy_and_legal,
)

__all__ = [
    "VendorApprovalWorkflow", "agent", "inspect_identity", "inspect_financials",
    "screen_compliance", "review_security", "review_privacy_and_legal",
]
