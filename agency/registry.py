"""Every architecture in the course, in one list."""

from dataclasses import dataclass
from importlib import import_module


@dataclass(frozen=True)
class Architecture:
    id: str
    title: str
    kind: str  # "script" runs in memory, "graph" uses checkpoints, "temporal" is durable
    module: str
    frameworks: tuple[str, ...]  # outermost first
    code: tuple[str, ...]  # files worth reading, most important first
    workflow: str = ""

    def load(self):
        return import_module(self.module)


P, C, G, T = "pydantic_ai", "langchain", "langgraph", "temporal"
_solo, _pairs, _trios = "agency/solo/", "agency/pairs/", "agency/trios/"

ARCHITECTURES = {
    a.id: a
    for a in [
        Architecture("plain", "Plain Python", "script", "agency.solo.plain_python", (),
                     (_solo + "plain_python.py", "agency/domain.py", "agency/services.py")),
        Architecture(P, "Pydantic AI", "script", "agency.solo.pydantic_agent", (P,),
                     (_solo + "pydantic_agent.py", "agency/brain.py")),
        Architecture(C, "LangChain", "script", "agency.solo.langchain_agent", (C,),
                     (_solo + "langchain_agent.py", "agency/brain.py")),
        Architecture(G, "LangGraph", "graph", "agency.solo.langgraph_flow", (G,),
                     (_solo + "langgraph_flow.py", "agency/office.py")),
        Architecture(T, "Temporal", "temporal", "agency.solo.temporal_flow", (T,),
                     (_solo + "temporal_flow.py", "agency/office.py"), "AdoptionWorkflow"),
        Architecture("pc", "Pydantic AI + LangChain", "script", "agency.pairs.pydantic_langchain", (P, C),
                     (_pairs + "pydantic_langchain.py", _solo + "pydantic_agent.py")),
        Architecture("cg", "LangChain + LangGraph", "graph", "agency.pairs.langchain_langgraph", (G, C),
                     (_pairs + "langchain_langgraph.py", _solo + "langchain_agent.py", _solo + "langgraph_flow.py")),
        Architecture("pg", "Pydantic AI + LangGraph", "graph", "agency.pairs.pydantic_langgraph", (G, P),
                     (_pairs + "pydantic_langgraph.py", _solo + "langgraph_flow.py", _solo + "pydantic_agent.py")),
        Architecture("pt", "Pydantic AI + Temporal", "temporal", "agency.pairs.pydantic_temporal", (T, P),
                     (_pairs + "pydantic_temporal.py", _solo + "temporal_flow.py"), "PydanticTemporalWorkflow"),
        Architecture("ct", "LangChain + Temporal", "temporal", "agency.pairs.langchain_temporal", (T, C),
                     (_pairs + "langchain_temporal.py", _solo + "langchain_agent.py"), "LangChainTemporalWorkflow"),
        Architecture("gt", "LangGraph + Temporal", "temporal", "agency.pairs.langgraph_temporal", (T, G),
                     (_pairs + "langgraph_temporal.py", _solo + "langgraph_flow.py"), "LangGraphTemporalWorkflow"),
        Architecture("pgt", "Pydantic AI + LangGraph + Temporal", "temporal",
                     "agency.trios.pydantic_langgraph_temporal", (T, G, P),
                     (_trios + "pydantic_langgraph_temporal.py", _pairs + "langgraph_temporal.py",
                      _pairs + "pydantic_temporal.py"), "PydanticLangGraphTemporalWorkflow"),
        Architecture("cgt", "LangChain + LangGraph + Temporal", "temporal",
                     "agency.trios.langchain_langgraph_temporal", (T, G, C),
                     (_trios + "langchain_langgraph_temporal.py", _pairs + "langgraph_temporal.py",
                      _solo + "langchain_agent.py"), "LangChainLangGraphTemporalWorkflow"),
        Architecture("pcg", "Pydantic AI + LangChain + LangGraph", "graph",
                     "agency.trios.pydantic_langchain_langgraph", (G, P, C),
                     (_trios + "pydantic_langchain_langgraph.py", _pairs + "pydantic_langgraph.py",
                      _pairs + "langchain_langgraph.py")),
        Architecture("pct", "Pydantic AI + LangChain + Temporal", "temporal",
                     "agency.trios.pydantic_langchain_temporal", (T, P, C),
                     (_trios + "pydantic_langchain_temporal.py", _pairs + "pydantic_temporal.py",
                      _pairs + "langchain_temporal.py"), "PydanticLangChainTemporalWorkflow"),
        Architecture("pcgt", "All four", "temporal", "agency.all_four", (T, G, P, C),
                     ("agency/all_four.py", _trios + "pydantic_langgraph_temporal.py",
                      _pairs + "langgraph_temporal.py", _pairs + "pydantic_temporal.py"), "AllFourWorkflow"),
    ]
}
