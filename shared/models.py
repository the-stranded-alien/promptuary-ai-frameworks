"""Shared, serializable contracts for the procurement case and its evidence."""
from enum import StrEnum
from pydantic import BaseModel, Field, computed_field


class EvidenceArea(StrEnum):
    IDENTITY = "identity"
    FINANCIAL = "financial"
    COMPLIANCE = "compliance"
    SECURITY = "security"
    PRIVACY_LEGAL = "privacy_legal"


class EvidenceStatus(StrEnum):
    CLEAR = "clear"
    REVIEW = "review"
    ADVERSE = "adverse"
    MISSING = "missing"


class ProcurementRequest(BaseModel):
    """The business context sent through every orchestration pattern."""

    vendor_name: str = Field(min_length=1)
    request_amount: int = Field(gt=0)
    contract_months: int = Field(default=36, ge=1, le=120)
    data_sensitivity: str = "employee_data"
    criticality: str = "high"
    business_owner: str = "Identity Platform Team"


class EvidenceFinding(BaseModel):
    """One evidence result from one specialist lane."""

    area: EvidenceArea
    status: EvidenceStatus
    summary: str
    source: str
    evidence_id: str
    risk_points: int = Field(ge=0, le=100)
    flags: list[str] = Field(default_factory=list)


class RiskFactor(BaseModel):
    name: str
    points: int = Field(ge=0)
    explanation: str


class VendorRiskReport(BaseModel):
    """Normalized evidence and explainable risk score shared by every stage."""

    vendor_name: str
    request_amount: int = Field(gt=0)
    contract_months: int = Field(default=36, ge=1, le=120)
    data_sensitivity: str = "employee_data"
    criticality: str = "high"
    business_owner: str = "Identity Platform Team"
    company_summary: str
    financial_health: str
    risk_score: int = Field(ge=0, le=100)
    flags: list[str] = Field(default_factory=list)
    evidence: list[EvidenceFinding] = Field(default_factory=list)
    risk_factors: list[RiskFactor] = Field(default_factory=list)
    sources: list[str] = Field(default_factory=list)

    @computed_field
    @property
    def evidence_complete(self) -> bool:
        return all(item.status is not EvidenceStatus.MISSING for item in self.evidence)


class Decision(StrEnum):
    AUTO_APPROVE = "auto_approve"
    HUMAN_REVIEW = "human_review"
    REJECT = "reject"


class PipelineResult(BaseModel):
    report: VendorRiskReport
    decision: Decision
    outcome_text: str
    approved_by: str | None = None
    controls: list[str] = Field(default_factory=list)


class ReviewPause(BaseModel):
    status: str = "awaiting_human"
    reviewer_question: str = "Approve this vendor with the listed controls?"
    report: VendorRiskReport


def route_report(report: VendorRiskReport) -> Decision:
    """The shared procurement policy. Every architecture calls the same rule."""
    if report.risk_score < 30:
        return Decision.AUTO_APPROVE
    if report.risk_score <= 75:
        return Decision.HUMAN_REVIEW
    return Decision.REJECT


def required_controls(report: VendorRiskReport) -> list[str]:
    """Controls attached to approved higher exposure cases."""
    controls: list[str] = []
    if report.data_sensitivity in {"employee_data", "sensitive"}:
        controls.append("Execute the data processing agreement before production data access")
    if report.contract_months >= 36:
        controls.append("Review security evidence and insurance annually")
    if report.risk_score >= 30:
        controls.append("Assign a named business owner and track open diligence flags")
    return controls


def finalize_report(report: VendorRiskReport, approved: bool | None = None) -> PipelineResult | None:
    """Build the shared business outcome; `None` means human review is still pending."""
    decision = route_report(report)
    if decision is Decision.HUMAN_REVIEW and approved is None:
        return None
    if decision is Decision.HUMAN_REVIEW and approved is False:
        return PipelineResult(
            report=report,
            decision=decision,
            outcome_text=f"Reviewer declined {report.vendor_name}; no onboarding record was created.",
            approved_by="Procurement risk approver",
        )
    controls = required_controls(report)
    if decision is Decision.REJECT:
        text = f"Rejection notice drafted for {report.vendor_name}: risk {report.risk_score}/100."
    elif decision is Decision.HUMAN_REVIEW:
        text = f"Approved with {len(controls)} onboarding controls for {report.vendor_name}."
    else:
        text = f"Onboarding summary ready for {report.vendor_name}: risk {report.risk_score}/100."
    return PipelineResult(
        report=report,
        decision=decision,
        outcome_text=text,
        approved_by="Procurement risk approver" if decision is Decision.HUMAN_REVIEW else None,
        controls=controls if decision is not Decision.REJECT else [],
    )
