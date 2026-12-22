from pydantic_ai import Agent, FunctionToolset
from pydantic_ai.models.test import TestModel

orders = FunctionToolset()


@orders.tool_plain
def find(order: str) -> str:
    """Find an order."""
    return "sent"


@orders.tool_plain
def cancel(order: str) -> str:
    """Cancel an order."""
    return "cancelled"


read_only = orders.filtered(lambda ctx, tool: tool.name == "find").prefixed("orders")

model = TestModel()
for name, toolset in {"for staff": orders.prefixed("orders"), "for customers": read_only}.items():
    Agent(model, toolsets=[toolset]).run_sync("Hello")
    tools = model.last_model_request_parameters.function_tools
    print(f"Tools {name}:", [tool.name for tool in tools])
