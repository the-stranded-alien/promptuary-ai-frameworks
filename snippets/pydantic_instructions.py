from dataclasses import dataclass

from pydantic_ai import Agent, RunContext

from agency.practice import pretend_model


@dataclass
class Customer:
    name: str
    is_member: bool


agent = Agent(
    pretend_model("Delivery is free for you, Sam."),
    deps_type=Customer,
    instructions="You answer customers of an online bookshop.",  # the same for every run
    model_settings={"temperature": 0, "max_tokens": 300},
)


@agent.instructions
def about_the_customer(ctx: RunContext[Customer]) -> str:  # worked out again for each run
    delivery = "free" if ctx.deps.is_member else "4 euros"
    return f"The customer is {ctx.deps.name}. Delivery costs them: {delivery}."


result = agent.run_sync("What does delivery cost?", deps=Customer("Sam", is_member=True))

print("What the model was told:")
print(result.all_messages()[0].instructions)
print()
print("Answer:", result.output)
