from pydantic_ai import Agent, RunContext, UsageLimits

from agency.practice import call, pretend_model

translator = Agent(pretend_model("Votre colis arrive demain."), instructions="Translate into French.")

support = Agent(
    pretend_model(call("translate", text="Your parcel arrives tomorrow."), "Votre colis arrive demain."),
    instructions="Answer in the customer's language.",
)


@support.tool
async def translate(ctx: RunContext, text: str) -> str:
    """Translate a text into French."""
    result = await translator.run(text, usage=ctx.usage)  # both agents count towards one total
    return result.output


result = support.run_sync("Où est mon colis ?", usage_limits=UsageLimits(request_limit=5))
print(result.output)
print("Requests, both agents together:", result.usage.requests)
