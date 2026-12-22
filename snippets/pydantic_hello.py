from pydantic_ai import Agent

from agency.practice import pretend_model

agent = Agent(
    pretend_model("Delivery takes two to three days."),  # or "anthropic:claude-sonnet-5-6"
    instructions="You answer customers of an online bookshop. Be brief.",
)

result = agent.run_sync("How long does delivery take?")

print(result.output)
print("Model requests:", result.usage.requests)
