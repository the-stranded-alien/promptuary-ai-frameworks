from dataclasses import dataclass

from langchain.agents import create_agent
from langchain.agents.middleware import ModelRequest, dynamic_prompt, wrap_model_call

from agency.practice import pretend_chat_model


@dataclass
class Customer:
    name: str
    is_member: bool


@dynamic_prompt
def shop_prompt(request: ModelRequest) -> str:
    customer = request.runtime.context
    return f"You help {customer.name}. Delivery is {'free' if customer.is_member else '4 euros'}."


small, large = pretend_chat_model("(small model) Free."), pretend_chat_model("(large model) Free.")


@wrap_model_call
def choose_model(request: ModelRequest, handler):
    print("prompt:", request.system_prompt)
    long_chat = len(request.messages) > 10
    return handler(request.override(model=large if long_chat else small))


agent = create_agent(small, middleware=[shop_prompt, choose_model], context_schema=Customer)
for length in (1, 11):
    messages = [{"role": "user", "content": "What does delivery cost?"}] * length
    state = agent.invoke({"messages": messages}, context=Customer("Sam", is_member=True))
    print("answer:", state["messages"][-1].text)
