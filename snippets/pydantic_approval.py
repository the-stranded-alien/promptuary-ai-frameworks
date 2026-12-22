from pydantic_ai import Agent, DeferredToolRequests, DeferredToolResults

from agency.practice import call, pretend_model

agent = Agent(
    pretend_model(call("ship_dragon", to="Milo"), "The dragon is on its way to Milo."),
    output_type=[str, DeferredToolRequests],  # the run may end with a question for you
)


@agent.tool_plain(requires_approval=True)
def ship_dragon(to: str) -> str:
    print(f"  (shipping a dragon to {to})")
    return "shipped"


first = agent.run_sync("Send Milo a dragon")
request = first.output.approvals[0]
print("Needs approval:", request.tool_name, request.args)

# You can store first.all_messages() in a database and come back tomorrow.
answers = DeferredToolResults(approvals={request.tool_call_id: True})
second = agent.run_sync(message_history=first.all_messages(), deferred_tool_results=answers)
print(second.output)
