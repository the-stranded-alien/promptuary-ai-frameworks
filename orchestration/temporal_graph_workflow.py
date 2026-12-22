"""Temporal-safe module for the Stage 4 graph workflow.

The Activity owns LangGraph execution. Its module import uses importlib because
the instructional directory name begins with digits.
"""
import asyncio
from datetime import timedelta
from importlib import import_module
from temporalio import activity, workflow
from temporalio.common import RetryPolicy


@activity.defn
async def execute_vendor_graph(
    vendor: str,
    amount: int,
    thread_id: str,
    approved: bool | None = None,
    contract_months: int = 36,
    data_sensitivity: str = "employee_data",
    criticality: str = "high",
    fail_area: str | None = None,
) -> dict:
    """Activity owns all graph/checkpointer interaction; no Temporal primitive here."""
    run_graph = import_module("02_langgraph_plus_pydantic_ai.workflow").run
    result = await asyncio.to_thread(
        run_graph, vendor, amount, thread_id, approved,
        case_id=thread_id,
        fail_area=fail_area,
        contract_months=contract_months,
        data_sensitivity=data_sensitivity,
        criticality=criticality,
    )
    return result if isinstance(result, dict) else {"result": str(result)}


@workflow.defn
class DurableGraphApprovalWorkflow:
    def __init__(self):
        self.approved: bool | None = None

    @workflow.signal
    def approval(self, approved: bool) -> None:
        self.approved = approved

    @workflow.run
    async def run(
        self,
        vendor: str,
        amount: int,
        run_key: str,
        contract_months: int = 36,
        data_sensitivity: str = "employee_data",
        criticality: str = "high",
        fail_area: str | None = None,
    ) -> dict:
        result = await workflow.execute_activity(
            execute_vendor_graph,
            args=[vendor, amount, run_key, None, contract_months, data_sensitivity, criticality, fail_area],
            start_to_close_timeout=timedelta(minutes=2),
            retry_policy=RetryPolicy(maximum_attempts=3),
        )
        if result.get("paused"):
            await workflow.wait_condition(lambda: self.approved is not None)
            result = await workflow.execute_activity(
                execute_vendor_graph,
                args=[vendor, amount, run_key, self.approved, contract_months, data_sensitivity, criticality, None],
                start_to_close_timeout=timedelta(minutes=2),
                retry_policy=RetryPolicy(maximum_attempts=3),
            )
        return result
