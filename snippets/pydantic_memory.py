from pydantic_ai import Agent, ModelMessagesTypeAdapter

from agency.practice import pretend_model

agent = Agent(pretend_model("Hello Sam!", "You are Sam, and you like crime novels."))

first = agent.run_sync("I am Sam and I like crime novels.")

# An agent has no memory of its own. You keep the messages and pass them back in.
saved = first.all_messages_json()
print("Saved", len(saved), "bytes. You choose where to keep them.")

history = ModelMessagesTypeAdapter.validate_json(saved)
second = agent.run_sync("Who am I?", message_history=history)
print(second.output)
print("Messages so far:", len(second.all_messages()))
