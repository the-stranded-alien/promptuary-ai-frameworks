"""LangChain alone: a ready-made agent loop, shaped by middleware."""

from langchain.agents import create_agent
from langchain.agents.middleware import (
    ModelCallLimitMiddleware,
    PIIMiddleware,
    ToolRetryMiddleware,
)
from langchain.agents.structured_output import ToolStrategy
from langchain.tools import ToolRuntime, tool

from agency import services
from agency.brain import briefing, langchain_model
from agency.domain import Assessment, Case, Outcome, Route, decide


@tool
async def inspect_home(runtime: ToolRuntime[Case]) -> dict:
    """Look at the applicant's home and rate its fire safety."""
    return await services.inspect_home(runtime.context)


@tool
async def check_references(runtime: ToolRuntime[Case]) -> dict:
    """Ask the references about the applicant's experience with dragons."""
    return await services.check_references(runtime.context)


@tool
async def search_registry(runtime: ToolRuntime[Case]) -> dict:
    """Search the registry for dragons this applicant has lost."""
    return await services.search_registry(runtime.context)


@tool
async def visit_home(runtime: ToolRuntime[Case]) -> dict:
    """Visit the home in person. Only for a second look."""
    return await services.visit_home(runtime.context)


TOOLS = [inspect_home, check_references, search_registry, visit_home]


def rulebook(names: list[str]) -> list:
    """The rules you can snap onto the agent in the workbench."""
    rules = {
        "call_limit": lambda: ModelCallLimitMiddleware(run_limit=6, exit_behavior="error"),
        "tool_retry": lambda: ToolRetryMiddleware(
            max_retries=2, retry_on=(services.RegistryTimeout,), initial_delay=0.5
        ),
    }
    return [rules[name]() for name in names if name in rules]


def build_investigator(rules: list[str]):
    return create_agent(
        langchain_model(),
        tools=TOOLS,
        system_prompt="Investigate the applicant with your tools, then fill in the assessment form.",
        response_format=ToolStrategy(Assessment),  # LangChain's version of a typed answer
        context_schema=Case,  # what tools receive through runtime.context
        middleware=rulebook(rules),
    )


def build_letter_writer(rules: list[str]):
    redact = [PIIMiddleware("email", strategy="redact")] if "redact_email" in rules else []
    return create_agent(langchain_model("letter_writer"), middleware=redact)


async def investigate(case: Case, look: int = 1, previous: Assessment | None = None) -> Assessment:
    known = previous.model_dump() if previous else None
    agent = build_investigator(case.settings.middleware)
    state = await agent.ainvoke(
        {"messages": [{"role": "user", "content": briefing(case, look, known)}]},
        context=case,
    )
    return state["structured_response"]


async def write_letter(case: Case, approved: bool, rules: list[str] | None = None) -> str:
    agent = build_letter_writer(case.settings.middleware if rules is None else rules)
    request = (
        f"Write to the applicant.\nApplicant: {case.applicant.name}\n"
        f"Contact: {case.applicant.email}\nDecision: {'approved' if approved else 'declined'}"
    )
    state = await agent.ainvoke({"messages": [{"role": "user", "content": request}]})
    return state["messages"][-1].text


async def run(case: Case) -> Outcome:
    form = await investigate(case)
    route = decide(form)
    if route is Route.SECOND_LOOK:
        form = await investigate(case, look=2, previous=form)
        route = decide(form, look=2)

    approved = route is Route.APPROVE
    if route is Route.ASK_BOSS:
        await services.phone_boss(case)
        approved = await services.wait_for_boss(case)

    if approved:
        await services.ship_dragon(case)
    return Outcome(approved=approved, letter=await write_letter(case, approved))
