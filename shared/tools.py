"""Deterministic mock evidence services and an offline typed Pydantic AI agent."""
import asyncio
from dataclasses import dataclass
from pydantic_ai import Agent, RunContext
from pydantic_ai.models.test import TestModel
from .models import (
    EvidenceArea,
    EvidenceFinding,
    EvidenceStatus,
    ProcurementRequest,
    RiskFactor,
    VendorRiskReport,
)


@dataclass
class ResearchDeps:
    """Per-run dependencies. `case_id` makes injected outages repeatable per case."""

    case_id: str = "local-case"
    fail_area: str | None = None
    calls: int = 0


# This gate models a transient remote service outage. The service fails once per
# (case, evidence area), then recovers. It is deliberately outside workflow state.
_FAILED_ONCE: set[tuple[str, str]] = set()


def reset_failure_gate(case_id: str | None = None) -> None:
    """Reset the local fault-injection switch for repeatable classroom runs."""
    if case_id is None:
        _FAILED_ONCE.clear()
    else:
        _FAILED_ONCE.difference_update(key for key in _FAILED_ONCE if key[0] == case_id)


def _finding(area: str, status: str, summary: str, source: str, evidence_id: str, points: int, flags: list[str] | None = None) -> dict:
    return {
        "area": area,
        "status": status,
        "summary": summary,
        "source": source,
        "evidence_id": evidence_id,
        "risk_points": points,
        "flags": flags or [],
    }


PROFILES: dict[str, dict] = {
    "northstar": {
        "company_summary": "Established supplier with stable revenue and a long operating record.",
        "financial_health": "Strong liquidity; low leverage; audited statements are current.",
        "findings": [
            _finding("identity", "clear", "Legal entity and beneficial ownership matched registry records.", "Company registry", "REG-2041", 2),
            _finding("financial", "clear", "Audited results show stable revenue and low leverage.", "Financial bureau", "FIN-2041", 4),
            _finding("compliance", "clear", "No sanctions match; required tax and certification records are current.", "Compliance screening", "CMP-2041", 2),
            _finding("security", "clear", "Independent security controls and current cyber insurance verified.", "Security review", "SEC-2041", 5),
            _finding("privacy_legal", "clear", "Data location, subprocessors, and draft DPA meet baseline requirements.", "Privacy and legal intake", "LEG-2041", 5),
        ],
    },
    "amber": {
        "company_summary": "Regional supplier with limited public history and a credible ownership record.",
        "financial_health": "Adequate cash flow; moderate debt; one audited period needs clarification.",
        "findings": [
            _finding("identity", "clear", "Legal entity matched; ownership evidence is one year old.", "Company registry", "REG-3188", 10, ["Ownership evidence needs refresh"]),
            _finding("financial", "review", "Cash flow is adequate but debt is elevated for a three-year term.", "Financial bureau", "FIN-3188", 14, ["Moderate debt", "Audited period needs clarification"]),
            _finding("compliance", "review", "No confirmed sanctions hit; one certification and tax attachment are pending.", "Compliance screening", "CMP-3188", 12, ["One compliance document pending"]),
            _finding("security", "review", "Control evidence is promising but independent validation is incomplete.", "Security review", "SEC-3188", 9, ["Security evidence incomplete"]),
            _finding("privacy_legal", "review", "Subprocessor list is available; DPA and liability language need review.", "Privacy and legal intake", "LEG-3188", 9, ["DPA terms need review"]),
        ],
    },
    "redwood": {
        "company_summary": "Recently formed supplier with repeated disputes and a short operating record.",
        "financial_health": "Weak liquidity; elevated debt; going-concern concern in recent filings.",
        "findings": [
            _finding("identity", "review", "Corporate ownership records conflict with the submitted supplier profile.", "Company registry", "REG-5520", 18, ["Ownership records conflict"]),
            _finding("financial", "adverse", "Liquidity is weak and debt is elevated; filings include a going-concern concern.", "Financial bureau", "FIN-5520", 24, ["Weak liquidity", "Going-concern concern"]),
            _finding("compliance", "adverse", "Potential sanctions screening hit and repeated late tax filings need resolution.", "Compliance screening", "CMP-5520", 22, ["Sanctions screening hit", "Late tax filings"]),
            _finding("security", "adverse", "Recent security incident has no complete independent remediation evidence.", "Security review", "SEC-5520", 15, ["Unverified security incident remediation"]),
            _finding("privacy_legal", "review", "Subprocessor and data-deletion commitments are incomplete.", "Privacy and legal intake", "LEG-5520", 9, ["Data deletion terms incomplete"]),
        ],
    },
}


def profile_for(vendor_name: str) -> dict:
    """Resolve familiar aliases to one deterministic mock supplier profile."""
    key = vendor_name.casefold()
    if "northstar" in key or "north star" in key:
        return PROFILES["northstar"]
    if "redwood" in key:
        return PROFILES["redwood"]
    # Amber is the default classroom profile so arbitrary names still produce a review case.
    return PROFILES["amber"]


def score_factors(request: ProcurementRequest, findings: list[EvidenceFinding]) -> list[RiskFactor]:
    factors = [RiskFactor(name=item.area.value, points=item.risk_points, explanation=item.summary) for item in findings]
    if request.request_amount >= 1_000_000:
        factors.append(RiskFactor(name="large contract", points=4, explanation="Requests of $1M or more receive an additional exposure factor."))
    if request.contract_months > 36:
        factors.append(RiskFactor(name="long contract", points=3, explanation="Terms beyond three years increase exposure."))
    if request.data_sensitivity == "sensitive":
        factors.append(RiskFactor(name="sensitive data", points=5, explanation="Restricted or sensitive data raises the impact of a supplier failure."))
    if request.criticality == "mission_critical":
        factors.append(RiskFactor(name="mission critical", points=3, explanation="A service on a critical path adds continuity exposure."))
    return factors


def make_report(request: ProcurementRequest) -> VendorRiskReport:
    profile = profile_for(request.vendor_name)
    findings = [EvidenceFinding.model_validate(row) for row in profile["findings"]]
    factors = score_factors(request, findings)
    score = min(100, sum(item.points for item in factors))
    flags = list(dict.fromkeys(flag for finding in findings for flag in finding.flags))
    return VendorRiskReport(
        vendor_name=request.vendor_name,
        request_amount=request.request_amount,
        contract_months=request.contract_months,
        data_sensitivity=request.data_sensitivity,
        criticality=request.criticality,
        business_owner=request.business_owner,
        company_summary=profile["company_summary"],
        financial_health=profile["financial_health"],
        risk_score=score,
        flags=flags,
        evidence=findings,
        risk_factors=factors,
        sources=list(dict.fromkeys(item.source for item in findings)),
    )


async def lookup_evidence(vendor_name: str, area: EvidenceArea, deps: ResearchDeps) -> EvidenceFinding:
    """One mock evidence API call with configurable one-time transient failure."""
    await asyncio.sleep(0.02)
    gate_key = (deps.case_id, area.value)
    if deps.fail_area == area.value and gate_key not in _FAILED_ONCE:
        _FAILED_ONCE.add(gate_key)
        raise TimeoutError(f"Injected transient {area.value} evidence service timeout")
    deps.calls += 1
    profile = profile_for(vendor_name)
    row = next(item for item in profile["findings"] if item["area"] == area.value)
    return EvidenceFinding.model_validate(row)


async def research_vendor(
    vendor_name: str,
    request_amount: int,
    deps: ResearchDeps,
    *,
    contract_months: int = 36,
    data_sensitivity: str = "employee_data",
    criticality: str = "high",
    business_owner: str = "Identity Platform Team",
) -> VendorRiskReport:
    """Run a five-lane typed Pydantic AI research agent against mock services."""
    request = ProcurementRequest(
        vendor_name=vendor_name,
        request_amount=request_amount,
        contract_months=contract_months,
        data_sensitivity=data_sensitivity,
        criticality=criticality,
        business_owner=business_owner,
    )
    expected = make_report(request)
    agent: Agent[ResearchDeps, VendorRiskReport] = Agent(
        TestModel(call_tools="all", custom_output_text=expected.model_dump_json()),
        deps_type=ResearchDeps,
        output_type=VendorRiskReport,
        instructions="Gather all five evidence areas using the tools, then return the validated report.",
        name="vendor-risk-research",
    )

    @agent.tool
    async def inspect_identity(ctx: RunContext[ResearchDeps], vendor: str) -> EvidenceFinding:
        """Check legal entity, registration, and beneficial ownership."""
        return await lookup_evidence(vendor, EvidenceArea.IDENTITY, ctx.deps)

    @agent.tool
    async def inspect_financials(ctx: RunContext[ResearchDeps], vendor: str) -> EvidenceFinding:
        """Check liquidity, leverage, audited periods, and going-concern evidence."""
        return await lookup_evidence(vendor, EvidenceArea.FINANCIAL, ctx.deps)

    @agent.tool
    async def screen_compliance(ctx: RunContext[ResearchDeps], vendor: str) -> EvidenceFinding:
        """Check sanctions, tax standing, and required certifications."""
        return await lookup_evidence(vendor, EvidenceArea.COMPLIANCE, ctx.deps)

    @agent.tool
    async def review_security(ctx: RunContext[ResearchDeps], vendor: str) -> EvidenceFinding:
        """Check security controls, incidents, and cyber insurance evidence."""
        return await lookup_evidence(vendor, EvidenceArea.SECURITY, ctx.deps)

    @agent.tool
    async def review_privacy_and_legal(ctx: RunContext[ResearchDeps], vendor: str) -> EvidenceFinding:
        """Check data location, subprocessors, DPA, and contract terms."""
        return await lookup_evidence(vendor, EvidenceArea.PRIVACY_LEGAL, ctx.deps)

    result = await agent.run(
        f"Research {vendor_name} for a ${request_amount:,}, {contract_months}-month identity platform contract."
        f" Data sensitivity: {data_sensitivity}; criticality: {criticality}.",
        deps=deps,
    )
    return result.output


def research_vendor_sync(vendor_name: str, request_amount: int, deps: ResearchDeps, **kwargs) -> VendorRiskReport:
    """Sync bridge for LangGraph's synchronous SqliteSaver invocation path."""
    return asyncio.run(research_vendor(vendor_name, request_amount, deps, **kwargs))
