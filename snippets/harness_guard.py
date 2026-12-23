from pydantic_ai import Agent
from pydantic_ai_harness import GuardrailResult, InputGuardrail, ToolGuardrail
from pydantic_ai_harness.guardrails.detectors import redact_personal_data

from agency.practice import call, pretend_model


def small_refunds_only(call_info) -> GuardrailResult:
    if call_info.name == "refund" and call_info.args["euros"] > 100:
        return GuardrailResult.block("Refunds above 100 euros need a manager.")
    return GuardrailResult.allow()


agent = Agent(
    pretend_model(call("refund", order="B99", euros=900), "I have asked a manager."),
    capabilities=[InputGuardrail(guard=redact_personal_data), ToolGuardrail(guard=small_refunds_only)],
)


@agent.tool_plain
def refund(order: str, euros: int) -> str:
    print("  PAYING", euros)  # never printed: the guard stands in front
    return "paid"


result = agent.run_sync("I am ada@example.com. Refund order B99, 900 euros.")
for message in result.all_messages():
    for part in message.parts:
        print(f"{part.part_kind}: {getattr(part, 'content', None) or part.args}")
