from pydantic_ai import Agent
from pydantic_ai_harness import Planning, SubAgent, SubAgents

from agency.practice import call, pretend_model

judge = Agent(
    pretend_model("The spine is broken. The photo looks real."),
    name="photo_judge",
    description="Judges photos of damaged books",
)
steps = ["Look at the photo", "Answer the customer"]
model = pretend_model(
    call("write_plan", items=[{"content": step} for step in steps]),
    call("delegate_task", agent_name="photo_judge", task="Is the book in photo 7 damaged?"),
    "Sorry about that! A new copy is on its way.",
)
desk = Agent(model, name="desk", capabilities=[Planning(), SubAgents([SubAgent(judge)])])

result = desk.run_sync("My copy of Dune arrived broken, see photo 7.")
for message in result.all_messages():
    for part in message.parts:
        if part.part_kind == "tool-return":
            print(f"{part.tool_name}:\n  " + str(part.content).strip().replace("\n", "\n  "))
print("Answer:", result.output)
print("Messages the desk has read:", len(result.all_messages()))
print("Model requests, both agents:", result.usage.requests)
