from pydantic import BaseModel
from pydantic_ai import Agent, models
from pydantic_ai.models.test import TestModel

models.ALLOW_MODEL_REQUESTS = False  # no test can call a paid model by accident


class Form(BaseModel):
    name: str
    fire_safety: int


agent = Agent("anthropic:claude-sonnet-5-6", output_type=Form, defer_model_check=True)


@agent.tool_plain
def inspect_home(address: str) -> str:
    return "Made of stone"


def test_the_clerk():
    # Swap the model without touching the code that uses the agent.
    with agent.override(model=TestModel()):
        result = agent.run_sync("Assess Greta")
    assert isinstance(result.output, Form)
    print("TestModel called every tool and invented a valid form:", result.output)


test_the_clerk()
