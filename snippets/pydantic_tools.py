from dataclasses import dataclass

from pydantic_ai import Agent, RunContext

from agency.practice import call, pretend_model


@dataclass
class Office:
    """Things your tools need: database clients, user IDs, settings."""

    clerk_name: str
    dragons: dict[str, int]


agent = Agent(
    pretend_model(call("count_dragons", kind="ember"), "We have 3 ember dragons."),
    deps_type=Office,
)


@agent.tool
def count_dragons(ctx: RunContext[Office], kind: str) -> int:
    """Count the dragons of one kind that are ready for adoption."""
    print(f"{ctx.deps.clerk_name} is counting {kind} dragons")
    return ctx.deps.dragons[kind]


result = agent.run_sync("Any ember dragons?", deps=Office("Ada", {"ember": 3, "frost": 1}))
print(result.output)

# The model never saw Office. It only saw the tool's name, docstring and arguments:
tool = agent._function_toolset.tools["count_dragons"]
print(tool.tool_def.parameters_json_schema)
