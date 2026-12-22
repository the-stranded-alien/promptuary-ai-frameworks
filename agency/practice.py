"""Pretend models for the small examples. They reply with a fixed list of answers, in order.

In your own code, delete these and pass a real model name, such as "anthropic:claude-sonnet-5-6".
"""

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from pydantic_ai.messages import ModelResponse, TextPart, ToolCallPart
from pydantic_ai.models.function import AgentInfo, FunctionModel


def call(tool: str, **args) -> tuple[str, dict]:
    """A scripted decision to call a tool. Use the name "answer" to hand in a typed answer."""
    return tool, args


def pretend_model(*replies: str | tuple[str, dict]) -> FunctionModel:
    def reply(messages, info: AgentInfo) -> ModelResponse:
        turn = sum(isinstance(m, ModelResponse) for m in messages) % len(replies)
        answer = replies[turn]
        if isinstance(answer, str):
            return ModelResponse(parts=[TextPart(answer)])
        name, args = answer
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name if name == "answer" else name, args)])

    return FunctionModel(reply)


class PretendChatModel(BaseChatModel):
    replies: list

    @property
    def _llm_type(self) -> str:
        return "pretend"

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs) -> ChatResult:
        turn = sum(isinstance(m, AIMessage) for m in messages)
        answer = self.replies[turn % len(self.replies)]
        if isinstance(answer, str):
            message = AIMessage(answer)
        else:
            message = AIMessage("", tool_calls=[{"name": answer[0], "args": answer[1], "id": f"call_{turn}"}])
        return ChatResult(generations=[ChatGeneration(message=message)])


def pretend_chat_model(*replies: str | tuple[str, dict]) -> PretendChatModel:
    return PretendChatModel(replies=list(replies))
