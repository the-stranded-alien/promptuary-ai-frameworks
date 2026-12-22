from dataclasses import dataclass

from pydantic_ai import Agent, RunContext

from agency.practice import call, pretend_model


@dataclass
class Shop:
    """Things your tools need: database clients, user IDs, settings."""

    customer_id: str
    stock: dict[str, int]


agent = Agent(
    pretend_model(call("count_copies", title="Dune"), "We have 3 copies of Dune."),
    deps_type=Shop,
)


@agent.tool
def count_copies(ctx: RunContext[Shop], title: str) -> int:
    """Count the copies of one book that are in stock."""
    print(f"Looking up {title} for customer {ctx.deps.customer_id}")
    return ctx.deps.stock[title]


result = agent.run_sync("Do you have Dune?", deps=Shop("c-42", {"Dune": 3, "Emma": 1}))
print(result.output)

# The model never saw Shop. It only saw the tool's name, docstring and arguments:
tool = agent._function_toolset.tools["count_copies"]
print(tool.tool_def.parameters_json_schema)
