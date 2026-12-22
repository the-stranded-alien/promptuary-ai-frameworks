from langgraph.checkpoint.memory import InMemorySaver
from langgraph.func import entrypoint, task
from langgraph.types import Command, interrupt


@task
def look_up(order: str) -> int:
    print("  looking up", order)
    return 900


@entrypoint(checkpointer=InMemorySaver())
def refund(order: str) -> str:
    total = look_up(order).result()  # a finished task is saved
    if total > 100 and not interrupt(f"Refund {total} euros?"):
        return "refused"
    return f"{order} is refunded"


config = {"configurable": {"thread_id": "B99"}}
print("First run")
print("  asks:", refund.invoke("B99", config)["__interrupt__"][0].value)
print("Resume")
print(" ", refund.invoke(Command(resume=True), config))
