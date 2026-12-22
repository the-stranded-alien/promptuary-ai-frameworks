from pydantic import BaseModel, Field
from pydantic_ai import Agent, ModelRetry

from agency.practice import call, pretend_model


class Form(BaseModel):
    name: str
    fire_safety: int = Field(ge=0, le=10)


agent = Agent(
    pretend_model(
        call("answer", name="Greta", fire_safety="very"),  # wrong type
        call("answer", name="greta", fire_safety=9),  # right type, breaks a house rule
        call("answer", name="Greta", fire_safety=9),
    ),
    output_type=Form,
    retries=3,
)


@agent.output_validator
def names_are_capitalised(form: Form) -> Form:
    if not form.name[0].isupper():
        raise ModelRetry("Write the name with a capital letter.")
    return form


result = agent.run_sync("Assess Greta")
form = result.output

print(repr(form))
print("fire_safety is an", type(form.fire_safety).__name__)
print("Tries needed:", result.usage.requests)
