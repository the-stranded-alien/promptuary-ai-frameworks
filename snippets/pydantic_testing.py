from pydantic import BaseModel
from pydantic_ai import Agent, models
from pydantic_ai.models.test import TestModel

models.ALLOW_MODEL_REQUESTS = False  # no test can call a paid model by accident


class Review(BaseModel):
    title: str
    stars: int


agent = Agent("anthropic:claude-sonnet-5-6", output_type=Review, defer_model_check=True)


@agent.tool_plain
def find_book(title: str) -> str:
    return "Emma, by Jane Austen"


def test_the_agent():
    # Swap the model without touching the code that uses the agent.
    with agent.override(model=TestModel()):
        result = agent.run_sync("Summarise this review")
    assert isinstance(result.output, Review)
    print("TestModel called every tool and invented a valid review:", result.output)


test_the_agent()
