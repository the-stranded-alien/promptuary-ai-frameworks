from pydantic_ai import Agent

from agency.practice import pretend_model

agent = Agent(
    pretend_model("Dragons sleep about 20 hours a day."),  # or "anthropic:claude-sonnet-5-6"
    instructions="You are a clerk at a dragon adoption agency. Be brief.",
)

result = agent.run_sync("How long do dragons sleep?")

print(result.output)
print("Model requests:", result.usage.requests)
