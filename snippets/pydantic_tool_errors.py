from pydantic_ai import Agent, ModelRetry

from agency.practice import call, pretend_model

ORDERS = {"A17": "sent on Monday"}

agent = Agent(
    pretend_model(
        call("find_order", order="17"),  # the model leaves out the letter
        call("find_order", order="A17"),
        "Your order was sent on Monday.",
    )
)


@agent.tool_plain(retries=2)
def find_order(order: str) -> str:
    """Find an order. Order numbers look like A17."""
    if order not in ORDERS:
        # The model can fix this, so tell it how.
        raise ModelRetry(f"There is no order {order!r}. Order numbers start with a letter.")
    return ORDERS[order]


result = agent.run_sync("Where is order 17?")
for message in result.all_messages():
    for part in message.parts:
        print(f"{part.part_kind:>12}:", getattr(part, "content", None) or part.args)
