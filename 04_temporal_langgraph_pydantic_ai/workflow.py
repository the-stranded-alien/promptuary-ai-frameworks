"""Stage 4 teaching entry point; actual Temporal classes live in a valid module name."""
from orchestration.temporal_graph_workflow import DurableGraphApprovalWorkflow, execute_vendor_graph

__all__ = ["DurableGraphApprovalWorkflow", "execute_vendor_graph"]
