from langchain_core.tools import tool
from pydantic_ai import Agent
from pydantic_ai.ext.langchain import tool_from_langchain

from agency.practice import call, pretend_model


@tool
def weigh_dragon(name: str) -> str:
    """Weigh a dragon. Imagine this came from a LangChain integration package."""
    return f"{name} weighs 412 kg"


agent = Agent(
    pretend_model(call("weigh_dragon", name="Cinder"), "Cinder weighs 412 kg."),
    tools=[tool_from_langchain(weigh_dragon)],
)

result = agent.run_sync("How heavy is Cinder?")
for message in result.all_messages():
    for part in message.parts:
        print(f"{part.part_kind:>12}:", getattr(part, "content", None) or part.args)
