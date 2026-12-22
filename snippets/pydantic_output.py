from pydantic import BaseModel, Field
from pydantic_ai import Agent, ModelRetry

from agency.practice import call, pretend_model


class Review(BaseModel):
    title: str
    stars: int = Field(ge=0, le=5)


agent = Agent(
    pretend_model(
        call("answer", title="Emma", stars="very"),  # wrong type
        call("answer", title="emma", stars=5),  # right type, breaks our own rule
        call("answer", title="Emma", stars=5),
    ),
    output_type=Review,
    retries=3,
)


@agent.output_validator
def titles_are_capitalised(review: Review) -> Review:
    if not review.title[0].isupper():
        raise ModelRetry("Write the title with a capital letter.")
    return review


result = agent.run_sync("Summarise this review of Emma: loved it!")
review = result.output

print(repr(review))
print("stars is an", type(review.stars).__name__)
print("Tries needed:", result.usage.requests)
