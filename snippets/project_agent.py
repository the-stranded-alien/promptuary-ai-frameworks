from dataclasses import dataclass

from pydantic import BaseModel, Field
from pydantic_ai import Agent, ModelRetry, RunContext, UsageLimits

from agency.practice import call, pretend_model


class Request(BaseModel):  # the form
    order: str = Field(description="Looks like B99")
    reason: str


@dataclass
class Shop:  # what the tools need, and the model must not choose
    customer: str
    orders: dict[str, tuple[str, int]]  # order: (customer, euros)


reader = Agent(
    pretend_model(
        call("find_order", order="B9"),  # a typing mistake
        call("find_order", order="B99"),
        call("answer", order="B99", reason="arrived broken"),
    ),
    deps_type=Shop,
    output_type=Request,
    instructions="Find the order the customer means. Never promise a refund.",
)


@reader.tool
def find_order(ctx: RunContext[Shop], order: str) -> str:
    """Look up one order of this customer."""
    owner, euros = ctx.deps.orders.get(order, (None, 0))
    if owner != ctx.deps.customer:
        raise ModelRetry(f"This customer has no order {order}. Read the message again.")
    return f"{order} cost {euros} euros"


def needs_manager(euros: int) -> bool:  # the policy: plain code, easy to test
    return euros > 100


shop = Shop("ada", {"B99": ("ada", 900), "A17": ("ben", 20)})
result = reader.run_sync(
    "Hi! My order B99 arrived broken.", deps=shop, usage_limits=UsageLimits(request_limit=6)
)
request = result.output
euros = shop.orders[request.order][1]  # the amount comes from your data, not from the model

print(repr(request))
print("Model requests:", result.usage.requests)
print("Needs a manager:", needs_manager(euros))
