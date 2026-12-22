from pydantic_ai import Agent, UsageLimitExceeded, UsageLimits

from agency.practice import call, pretend_model

agent = Agent(pretend_model(call("search", text="Dune")))  # asks for the same search for ever


@agent.tool_plain
def search(text: str) -> str:
    """Search the shop."""
    print("  searching for", text)
    return "nothing found"


try:
    agent.run_sync("Find Dune", usage_limits=UsageLimits(request_limit=3, tool_calls_limit=10))
except UsageLimitExceeded as error:
    print("Stopped:", error)
