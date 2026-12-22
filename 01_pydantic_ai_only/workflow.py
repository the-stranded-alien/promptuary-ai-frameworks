"""Stage 1: typed evidence agent plus ordinary Python control flow."""
import asyncio
from shared.models import PipelineResult, ReviewPause, finalize_report
from shared.tools import ResearchDeps, research_vendor


async def run(
    vendor: str,
    amount: int,
    *,
    approve: bool | None = None,
    case_id: str = "stage1-case",
    fail_area: str | None = None,
    contract_months: int = 36,
    data_sensitivity: str = "employee_data",
    criticality: str = "high",
) -> PipelineResult | ReviewPause:
    """Run the complete case; pending approval remains process-local in this stage."""
    deps = ResearchDeps(case_id=case_id, fail_area=fail_area)
    try:
        report = await research_vendor(
            vendor,
            amount,
            deps,
            contract_months=contract_months,
            data_sensitivity=data_sensitivity,
            criticality=criticality,
        )
    except TimeoutError:
        # Basic retry is handwritten Python. The one-shot mock service recovers.
        report = await research_vendor(
            vendor,
            amount,
            deps,
            contract_months=contract_months,
            data_sensitivity=data_sensitivity,
            criticality=criticality,
        )
    outcome = finalize_report(report, approve)
    return outcome if outcome is not None else ReviewPause(report=report)


if __name__ == "__main__":
    result = asyncio.run(run("Amber Identity", 2_400_000, fail_area="financial"))
    print(result.model_dump_json(indent=2))
