"""Temporal-safe module for the Stage 3 Pydantic AI workflow.

Temporal's workflow sandbox imports workflow classes by their __module__ name.
Keep this definition in a regular Python module name; the numbered curriculum
directory re-exports it for learners.
"""
from pydantic_ai import Agent, RunContext
from pydantic_ai.models.test import TestModel
from temporalio import workflow
from pydantic_ai_harness.temporal import PydanticAIWorkflow, TemporalDurability
from shared.models import Decision, ProcurementRequest, finalize_report, route_report
from shared.tools import EvidenceArea, EvidenceFinding, ResearchDeps, lookup_evidence, make_report


async def inspect_identity(ctx: RunContext[ResearchDeps], vendor: str) -> EvidenceFinding:
    """Check legal entity registration and beneficial ownership."""
    return await lookup_evidence(vendor, EvidenceArea.IDENTITY, ctx.deps)


async def inspect_financials(ctx: RunContext[ResearchDeps], vendor: str) -> EvidenceFinding:
    """Check liquidity, leverage, audited periods, and going-concern evidence."""
    return await lookup_evidence(vendor, EvidenceArea.FINANCIAL, ctx.deps)


async def screen_compliance(ctx: RunContext[ResearchDeps], vendor: str) -> EvidenceFinding:
    """Check sanctions, tax standing, and required certifications."""
    return await lookup_evidence(vendor, EvidenceArea.COMPLIANCE, ctx.deps)


async def review_security(ctx: RunContext[ResearchDeps], vendor: str) -> EvidenceFinding:
    """Check controls, incidents, and cyber insurance."""
    return await lookup_evidence(vendor, EvidenceArea.SECURITY, ctx.deps)


async def review_privacy_and_legal(ctx: RunContext[ResearchDeps], vendor: str) -> EvidenceFinding:
    """Check data regions, subprocessors, DPA, and contract terms."""
    return await lookup_evidence(vendor, EvidenceArea.PRIVACY_LEGAL, ctx.deps)


agent: Agent[ResearchDeps, VendorRiskReport] = Agent(
    TestModel(call_tools="all"),
    deps_type=ResearchDeps,
    output_type=VendorRiskReport,
    name="vendor-risk-agent",
    tools=[inspect_identity, inspect_financials, screen_compliance, review_security, review_privacy_and_legal],
    capabilities=[TemporalDurability()],
    instructions="Call the vendor registry and return a typed vendor risk report.",
)


@workflow.defn
class VendorApprovalWorkflow(PydanticAIWorkflow):
    __pydantic_ai_agents__ = [agent]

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
        contract_months: int = 36,
        data_sensitivity: str = "employee_data",
        criticality: str = "high",
        fail_area: str | None = None,
    ) -> dict:
        deps = ResearchDeps(case_id=workflow.info().workflow_id, fail_area=fail_area)
        await agent.run(
            f"Research {vendor}; request ${amount}; contract {contract_months} months; "
            f"data sensitivity {data_sensitivity}; criticality {criticality}.", deps=deps,
        )
        request = ProcurementRequest(
            vendor_name=vendor, request_amount=amount, contract_months=contract_months,
            data_sensitivity=data_sensitivity, criticality=criticality,
        )
        report = make_report(request)
        decision = route_report(report)
        if decision is Decision.HUMAN_REVIEW:
            await workflow.wait_condition(lambda: self.approved is not None)
            if not self.approved:
                outcome = finalize_report(report, False)
                return outcome.model_dump(mode="json")
        outcome = finalize_report(report, self.approved if decision is Decision.HUMAN_REVIEW else None)
        return outcome.model_dump(mode="json")
