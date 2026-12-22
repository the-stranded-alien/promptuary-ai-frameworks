from langchain.messages import AIMessage, HumanMessage, SystemMessage

from agency.practice import pretend_chat_model

# With a real provider: init_chat_model("anthropic:claude-sonnet-5-6")
model = pretend_chat_model("Two to three days.")

reply = model.invoke(
    [
        SystemMessage("You answer customers of an online bookshop."),
        HumanMessage("How long does delivery take?"),
    ]
)

print(type(reply) is AIMessage, "|", reply.text)
print("Tool calls:", reply.tool_calls)

# Many inputs at once. Results keep the order of the inputs.
print([r.text for r in model.batch(["To Paris?", "To Oslo?"])])
