"""An agent with no framework, so you can see every part."""

import json


def count_copies(title: str) -> int:
    return {"Dune": 3, "Emma": 1}[title]


TOOLS = {"count_copies": count_copies}


def model(messages: list[dict]) -> dict:
    """Stands in for a language model. It only ever sees the messages, and only ever returns data."""
    if messages[-1]["role"] == "user":
        return {"tool": "count_copies", "args": {"title": "Dune"}}
    return {"text": f"We have {messages[-1]['content']} copies of Dune."}


messages = [{"role": "user", "content": "Do you have Dune?"}]

for turn in range(5):  # a limit, so that it always ends
    answer = model(messages)
    messages.append({"role": "assistant", "content": json.dumps(answer)})
    if "text" in answer:  # no tool wanted: this is the final answer
        break
    result = TOOLS[answer["tool"]](**answer["args"])  # your code runs the tool, not the model
    messages.append({"role": "tool", "content": str(result)})

for message in messages:
    print(f"{message['role']:>9}: {message['content']}")
