from langchain.agents import create_agent
from langchain.agents.structured_output import ToolStrategy
from pydantic import BaseModel, Field

from agency.practice import call, pretend_chat_model


class Review(BaseModel):
    title: str
    stars: int = Field(ge=0, le=5)


agent = create_agent(
    pretend_chat_model(
        call("Review", title="Emma", stars="very"),  # wrong type
        call("Review", title="Emma", stars=5),
    ),
    response_format=ToolStrategy(Review),
)

state = agent.invoke({"messages": [{"role": "user", "content": "Summarise this review of Emma: loved it!"}]})

print(repr(state["structured_response"]))
print("What LangChain told the model after the first try:")
print(state["messages"][2].text)
