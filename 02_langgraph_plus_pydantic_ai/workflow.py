"""Stage 2: LangGraph owns process state; a Pydantic AI agent owns evidence extraction."""
import sqlite3
from typing import Any, TypedDict
from langgraph.graph import END, START, StateGraph
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.types import Command, interrupt
from shared.models import Decision, VendorRiskReport, finalize_report, route_report
from shared.tools import ResearchDeps, research_vendor_sync


class State(TypedDict, total=False):
    vendor: str
    amount: int
    contract_months: int
    data_sensitivity: str
    criticality: str
    case_id: str
    fail_area: str | None
    report: dict[str, Any]
    decision: str
    outcome: dict[str, Any]


def build_graph(db_path: str = "checkpoints.sqlite"):
    def intake(state: State) -> dict:
        return {"case_id": state.get("case_id", state["vendor"].casefold().replace(" ", "-"))}

    def research(state: State) -> dict:
        deps = ResearchDeps(case_id=state["case_id"], fail_area=state.get("fail_area"))
        # A node retry is a local teaching policy. In production this may be split
        # into one node per evidence service or delegated to a durable task system.
        try:
            report = research_vendor_sync(
                state["vendor"], state["amount"], deps,
                contract_months=state.get("contract_months", 36),
                data_sensitivity=state.get("data_sensitivity", "employee_data"),
                criticality=state.get("criticality", "high"),
            )
        except TimeoutError:
            report = research_vendor_sync(
                state["vendor"], state["amount"], deps,
                contract_months=state.get("contract_months", 36),
                data_sensitivity=state.get("data_sensitivity", "employee_data"),
                criticality=state.get("criticality", "high"),
            )
        return {"report": report.model_dump(), "decision": route_report(report).value}

    def review(state: State) -> dict:
        # Interrupt payload is JSON-serializable and displayed to a reviewer.
        approved = interrupt({
            "question": "Approve this vendor with the listed controls?",
            "vendor": state["vendor"],
            "risk_score": state["report"]["risk_score"],
            "flags": state["report"]["flags"],
        })
        report = VendorRiskReport.model_validate(state["report"])
        outcome = finalize_report(report, approved)
        return {"outcome": outcome.model_dump() if outcome else {}}

    def approve(state: State) -> dict:
        report = VendorRiskReport.model_validate(state["report"])
        return {"outcome": finalize_report(report).model_dump()}

    def reject(state: State) -> dict:
        report = VendorRiskReport.model_validate(state["report"])
        return {"outcome": finalize_report(report).model_dump()}

    graph = StateGraph(State)
    graph.add_node("intake", intake)
    graph.add_node("research", research)
    graph.add_node("review", review)
    graph.add_node("approve", approve)
    graph.add_node("reject", reject)
    graph.add_edge(START, "intake")
    graph.add_edge("intake", "research")
    graph.add_conditional_edges("research", lambda state: state["decision"], {
        Decision.AUTO_APPROVE.value: "approve",
        Decision.HUMAN_REVIEW.value: "review",
        Decision.REJECT.value: "reject",
    })
    graph.add_edge("review", END)
    graph.add_edge("approve", END)
    graph.add_edge("reject", END)
    conn = sqlite3.connect(db_path, check_same_thread=False)
    return graph.compile(checkpointer=SqliteSaver(conn)), conn


def run(
    vendor: str,
    amount: int,
    thread_id: str,
    approve: bool | None = None,
    *,
    case_id: str | None = None,
    fail_area: str | None = None,
    contract_months: int = 36,
    data_sensitivity: str = "employee_data",
    criticality: str = "high",
    db_path: str = "checkpoints.sqlite",
) -> dict:
    graph, conn = build_graph(db_path)
    config = {"configurable": {"thread_id": thread_id}}
    if approve is None:
        result = graph.invoke({
            "vendor": vendor,
            "amount": amount,
            "case_id": case_id or thread_id,
            "fail_area": fail_area,
            "contract_months": contract_months,
            "data_sensitivity": data_sensitivity,
            "criticality": criticality,
        }, config)
    else:
        result = graph.invoke(Command(resume=approve), config)
    paused = bool(graph.get_state(config).next)
    conn.close()
    return {"paused": paused, "thread_id": thread_id, "state": result}


if __name__ == "__main__":
    print(run("Amber Identity", 2_400_000, "lab-amber-enterprise", fail_area="financial"))
