from langchain.agents import create_agent
from langchain.agents.structured_output import ToolStrategy
from pydantic import BaseModel, Field

from agency.practice import call, pretend_chat_model


class Form(BaseModel):
    name: str
    fire_safety: int = Field(ge=0, le=10)


agent = create_agent(
    pretend_chat_model(
        call("Form", name="Greta", fire_safety="very"),  # wrong type
        call("Form", name="Greta", fire_safety=9),
    ),
    response_format=ToolStrategy(Form),
)

state = agent.invoke({"messages": [{"role": "user", "content": "Assess Greta"}]})

print(repr(state["structured_response"]))
print("What LangChain told the model after the first try:")
print(state["messages"][2].text)
