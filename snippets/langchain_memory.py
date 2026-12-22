from langchain.agents import create_agent
from langgraph.checkpoint.memory import InMemorySaver

from agency.practice import pretend_chat_model

agent = create_agent(pretend_chat_model("Hello Sam!", "You are Sam."), checkpointer=InMemorySaver())


def say(text: str, thread: str) -> None:
    config = {"configurable": {"thread_id": thread}}
    state = agent.invoke({"messages": [{"role": "user", "content": text}]}, config)
    print(f"[{thread}] {len(state['messages'])} messages, last: {state['messages'][-1].text}")


say("I am Sam", thread="chat-1")
say("Who am I?", thread="chat-1")  # only the new message is sent in
say("Who am I?", thread="chat-2")  # another thread knows nothing about Sam
