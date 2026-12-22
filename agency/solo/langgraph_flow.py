"""LangGraph alone: the process becomes a graph. No AI model is involved at all."""

from typing import Any, Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import RetryPolicy, interrupt

from agency import services
from agency.domain import Assessment, Case, Outcome, Route, decide


class State(TypedDict, total=False):
    """What the graph knows about one case. Saved after every step."""

    look: int
    form: dict[str, Any]
    approved: bool
    outcome: dict[str, Any]


# --- nodes: do one thing, return what changed ---


async def investigate(state: State, runtime: Runtime[Case]) -> State:
    case, look = runtime.context, state.get("look", 0) + 1
    if look == 1:
        home = await services.inspect_home(case)
        references = await services.check_references(case)
        registry = await services.search_registry(case)
        facts = {"experience": references["experience"], **registry}
    else:
        home = await services.visit_home(case)
        facts = {k: state["form"][k] for k in ("experience", "missing_dragons")}
    form = Assessment(
        **facts,
        fire_safety=home["fire_safety"],
        confidence=0.9 if home["clear_view"] else 0.45,
        summary=f"Look number {look}",
    )
    return {"look": look, "form": form.model_dump()}


async def phone_boss(state: State, runtime: Runtime[Case]) -> State:
    if not runtime.context.settings.phone_in_same_node:
        await services.phone_boss(runtime.context)
    return {}


async def boss_decision(state: State, runtime: Runtime[Case]) -> State:
    if runtime.context.settings.phone_in_same_node:
        await services.phone_boss(runtime.context)  # A trap: this runs again on resume.
    approved = interrupt({"question": "May they have a dragon?", "form": state["form"]})
    return {"approved": approved}


async def ship(state: State, runtime: Runtime[Case]) -> State:
    await services.ship_dragon(runtime.context)
    return {"approved": True}


async def write_letter(state: State, runtime: Runtime[Case]) -> State:
    approved = state.get("approved", False)
    letter = await services.plain_letter(runtime.context, approved)
    return {"outcome": Outcome(approved=approved, letter=letter).model_dump()}


# --- edges: choose what comes next ---


def after_investigate(state: State) -> Literal["investigate", "phone_boss", "ship", "write_letter"]:
    route = decide(Assessment(**state["form"]), state["look"])
    return {
        Route.SECOND_LOOK: "investigate",
        Route.ASK_BOSS: "phone_boss",
        Route.APPROVE: "ship",
        Route.REJECT: "write_letter",
    }[route]


def after_boss(state: State) -> Literal["ship", "write_letter"]:
    return "ship" if state["approved"] else "write_letter"


def build_graph() -> StateGraph:
    graph = StateGraph(State, context_schema=Case)
    graph.add_node("investigate", investigate, retry_policy=RetryPolicy(max_attempts=3))
    graph.add_node("phone_boss", phone_boss)
    graph.add_node("boss_decision", boss_decision)
    graph.add_node("ship", ship)
    graph.add_node("write_letter", write_letter)

    graph.add_edge(START, "investigate")
    graph.add_conditional_edges("investigate", after_investigate)
    graph.add_edge("phone_boss", "boss_decision")
    graph.add_conditional_edges("boss_decision", after_boss)
    graph.add_edge("ship", "write_letter")
    graph.add_edge("write_letter", END)
    return graph
