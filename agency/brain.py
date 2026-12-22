"""A scripted model, so the course runs offline, free, and the same way every time.

The frameworks around it are real: real agent loops, tool calls, validation and retries.
Only the "thinking" is scripted. It reads the actual tool results and fills in the form from them.

Set AGENCY_MODEL (for example "anthropic:claude-sonnet-5-6") to use a real model in both frameworks.
"""

import asyncio
import json
import os
import re
from typing import Any

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from pydantic_ai.messages import (
    ModelMessage,
    ModelResponse,
    ToolCallPart,
    ToolReturnPart,
    UserPromptPart,
)
from pydantic_ai.models.function import AgentInfo, FunctionModel

from agency import store
from agency.services import SECONDS_PER_CALL, current_case, current_case_id

REAL_MODEL = os.environ.get("AGENCY_MODEL")
FIRST_LOOK = ["inspect_home", "check_references", "search_registry"]


def briefing(case, look: int, previous: dict | None) -> str:
    """The prompt every agent in the course receives."""
    text = f"Investigate {case.applicant.name}. Their pitch: {case.applicant.pitch}"
    if look > 1:
        text += f"\nSecond look: visit the home in person. Known so far: {json.dumps(previous)}"
    return text


async def think(layer: str, prompt: str, results: dict[str, dict], turn: int) -> tuple[str, dict]:
    """Choose the next step: call one tool, or hand in the form."""
    case = current_case()
    second_look = "Second look" in prompt
    look = 2 if second_look else 1
    store.trace(case.id, layer, "model", "The model is thinking", stage="investigate",
                key=f"model:{look}:{turn}", turn=turn)
    await asyncio.sleep(SECONDS_PER_CALL)

    if case.settings.runaway and turn < 14:
        step = ("search_registry", {})
    elif todo := [t for t in (["visit_home"] if second_look else FIRST_LOOK) if t not in results]:
        step = (todo[0], {})
    else:
        step = ("form", _fill_in_form(case, prompt, results, second_look))

    title = "Model: hand in the form" if step[0] == "form" else f"Model: call {step[0]}"
    store.trace(case.id, layer, "form" if step[0] == "form" else "tool_choice", title,
                stage="investigate", turn=turn, form=step[1] if step[0] == "form" else None)
    return step


def _fill_in_form(case, prompt: str, results: dict[str, dict], second_look: bool) -> dict:
    known = json.loads(prompt.split("Known so far: ", 1)[1]) if second_look else {}
    known.pop("summary", None)
    known.pop("confidence", None)
    clear = True
    for result in results.values():
        clear = result.get("clear_view", clear)
        known.update({k: v for k, v in result.items() if k not in ("home", "clear_view")})
    form: dict[str, Any] = {
        **known,
        "confidence": 0.9 if clear else 0.45,
        "summary": f"{case.applicant.home}. Fire safety {known['fire_safety']}/10, "
        f"experience {known['experience']}/10, missing dragons: {known['missing_dragons']}.",
    }
    if case.settings.bad_form and store.fire_once(case.id, "bad_form"):
        form["fire_safety"] = "very"  # Not a number. The framework has to notice.
    return form


# --- Pydantic AI side ----------------------------------------------------------------------


async def _pydantic_ai_step(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
    parts = [part for message in messages for part in message.parts]
    prompt = next(str(p.content) for p in parts if isinstance(p, UserPromptPart))
    returns = [p for p in parts if isinstance(p, ToolReturnPart)]
    results = {p.tool_name: _as_dict(p.content) for p in returns if p.outcome == "success"}
    if returns and returns[-1].outcome == "retried":
        store.trace(current_case_id(), "pydantic_ai", "retry", "Pydantic AI sent it back to the model",
                    stage="investigate", detail=str(returns[-1].content))
    turn = sum(isinstance(m, ModelResponse) for m in messages) + 1
    name, args = await think("pydantic_ai", prompt, results, turn)
    if name == "form":
        name = info.output_tools[0].name
    return ModelResponse(parts=[ToolCallPart(name, args)])


def pydantic_ai_model():
    return REAL_MODEL or FunctionModel(_pydantic_ai_step, model_name="scripted-clerk")


# --- LangChain side ------------------------------------------------------------------------


class ScriptedChatModel(BaseChatModel):
    """The same script, wearing LangChain's chat model interface."""

    role: str = "investigator"

    @property
    def _llm_type(self) -> str:
        return "scripted"

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs) -> ChatResult:
        return asyncio.run(self._agenerate(messages))

    async def _agenerate(self, messages, stop=None, run_manager=None, **kwargs) -> ChatResult:
        if self.role == "letter_writer":
            reply = AIMessage(await _write_letter(messages))
        else:
            reply = await self._investigate(messages)
        return ChatResult(generations=[ChatGeneration(message=reply)])

    async def _investigate(self, messages) -> AIMessage:
        start = max(i for i, m in enumerate(messages) if isinstance(m, HumanMessage))
        recent = messages[start:]
        results = {
            m.name: _as_dict(m.content)
            for m in recent
            if isinstance(m, ToolMessage) and m.status != "error" and m.name != "Assessment"
        }
        last = recent[-1]
        if isinstance(last, ToolMessage) and (last.name == "Assessment" or last.status == "error"):
            store.trace(current_case_id(), "langchain", "retry", "LangChain sent it back to the model",
                        stage="investigate", detail=str(last.content))
        turn = sum(isinstance(m, AIMessage) for m in recent) + 1
        name, args = await think("langchain", str(recent[0].content), results, turn)
        call = {"name": "Assessment" if name == "form" else name, "args": args, "id": f"call_{len(messages)}"}
        return AIMessage("", tool_calls=[call])


async def _write_letter(messages) -> str:
    """Write a letter using only what is in the prompt, so redaction upstream shows in the result."""
    prompt = str(messages[-1].content)
    store.trace(current_case_id(), "langchain", "model", "The specialist is writing the letter",
                stage="letter", key="letter:1", prompt=prompt)
    await asyncio.sleep(SECONDS_PER_CALL)
    name = re.search(r"Applicant: (.+)", prompt)[1]
    contact = re.search(r"Contact: (.+)", prompt)[1]
    good_news = "Decision: approved" in prompt
    body = "a dragon is on its way to you. Please open a window." if good_news else (
        "we cannot place a dragon with you at this time. We do have some lovely newts."
    )
    return f"Dear {name}, {body} (Contact on file: {contact})"


def langchain_model(role: str = "investigator"):
    if REAL_MODEL:
        from langchain.chat_models import init_chat_model

        return init_chat_model(REAL_MODEL)
    return ScriptedChatModel(role=role)


def _as_dict(content) -> dict:
    if isinstance(content, dict):
        return content
    try:
        value = json.loads(content)
    except (TypeError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}
