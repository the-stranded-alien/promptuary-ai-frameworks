"""A no-API-key LangChain `create_agent` tool-loop comparison.

The fake model scripts one tool call and one final message. This keeps the
framework comparison runnable offline; production can replace it with any
provider-backed LangChain chat model without changing the tool or agent shape.
"""
from typing import Any
from pydantic import PrivateAttr
from langchain.agents import create_agent
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langchain_core.tools import tool
from shared.models import ProcurementRequest, VendorRiskReport
from shared.tools import make_report, profile_for


@tool
def lookup_vendor_evidence(vendor: str) -> dict[str, Any]:
    """Fetch mock identity, finance, compliance, security, and privacy evidence."""
    profile = profile_for(vendor)
    return {"company_summary": profile["company_summary"], "financial_health": profile["financial_health"], "findings": profile["findings"]}


class ScriptedVendorModel(BaseChatModel):
    """Small deterministic tool-calling model used only by this teaching example."""

    vendor: str = "Amber Identity"
    _turn: int = PrivateAttr(default=0)

    @property
    def _llm_type(self) -> str:
        return "scripted-vendor-tool-loop"

    def bind_tools(self, tools: Any, **kwargs: Any) -> "ScriptedVendorModel":
        return self

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: Any = None,
        **kwargs: Any,
    ) -> ChatResult:
        if self._turn == 0:
            response = AIMessage(content="", tool_calls=[{
                "name": "lookup_vendor_evidence",
                "args": {"vendor": self.vendor},
                "id": "vendor-evidence-1",
                "type": "tool_call",
            }])
        else:
            response = AIMessage(content="Evidence retrieved. The application will validate and route the report.")
        self._turn += 1
        return ChatResult(generations=[ChatGeneration(message=response)])


def run(
    vendor: str = "Amber Identity",
    amount: int = 2_400_000,
    *,
    contract_months: int = 36,
    data_sensitivity: str = "sensitive",
    criticality: str = "mission_critical",
) -> tuple[dict, VendorRiskReport]:
    model = ScriptedVendorModel(vendor=vendor)
    agent = create_agent(
        model=model,
        tools=[lookup_vendor_evidence],
        system_prompt="Use the vendor evidence tool before handing the case back to the application.",
        name="procurement-evidence-agent",
    )
    messages = agent.invoke({"messages": [{"role": "user", "content": f"Research {vendor}."}]})
    report = make_report(ProcurementRequest(
        vendor_name=vendor,
        request_amount=amount,
        contract_months=contract_months,
        data_sensitivity=data_sensitivity,
        criticality=criticality,
    ))
    return messages, report


if __name__ == "__main__":
    result, report = run()
    print(f"LangChain messages: {len(result['messages'])}")
    print(report.model_dump_json(indent=2))
