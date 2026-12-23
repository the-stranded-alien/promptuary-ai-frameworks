from pydantic_ai import Agent
from pydantic_ai_harness import Memory
from pydantic_ai_harness.memory import InMemoryMemoryStore

from agency.practice import call, pretend_model

notebook = InMemoryMemoryStore()  # SqliteMemoryStore or PostgresMemoryStore in real use


def desk(model, customer: str) -> Agent:
    # Your code chooses the notebook. The model can't ask for another customer's.
    return Agent(model, capabilities=[Memory(notebook, namespace=customer)])


monday = pretend_model(call("write_memory", content="Prefers paperbacks."), "Noted!")
print("Monday:", desk(monday, "ada").run_sync("I only like paperbacks.").output)

for customer in ("ada", "ben"):
    friday = desk(pretend_model("Hello again!"), customer).run_sync("Hello")  # a new conversation
    seen = " ".join(str(getattr(part, "content", part)) for m in friday.all_messages() for part in m.parts)
    print(f"Friday, {customer}: the model can read the note:", "Prefers paperbacks" in seen)
