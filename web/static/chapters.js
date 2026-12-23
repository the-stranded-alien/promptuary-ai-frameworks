// Every page of the course, in reading order.
const group = (title, items, more = {}) => ({ title, items: items.map(([id, name]) => ({ id, name })), ...more });

export const GROUPS = [
  group("Foundations", [["welcome", "Start here"], ["plain-words", "The four in plain words"], ["agent-basics", "How an agent works"], ["patterns", "Six shapes of AI work"], ["setup", "Set up your computer"], ["resources", "Official docs in one place"], ["glossary", "All the words"]]),
  group("Pydantic AI", [["pydantic-intro", "What is Pydantic AI?"], ["pydantic-agents", "Agents, models and instructions"], ["pydantic-tools", "Tools and dependencies"], ["pydantic-output", "Typed output"], ["pydantic-production", "Memory, limits and tests"], ["pydantic-deep", "Pydantic AI in full"]], { guide: "pydantic-ai" }),
  group("Build a harness", [["harness-intro", "What is a harness?"], ["harness-work", "Files, commands, sandboxes"], ["harness-helpers", "Plans, helpers and memory"], ["harness-safety", "Guardrails and approval"], ["harness-build", "Build your own harness"]], { guide: "pydantic-ai-harness" }),
  group("LangChain", [["langchain-intro", "What is LangChain?"], ["langchain-agents", "Models, tools and create_agent"], ["langchain-middleware", "Middleware"], ["langchain-memory", "Memory, streaming and approval"], ["langchain-production", "Documents, tests and production"], ["langchain-deep", "LangChain in full"]], { guide: "langchain" }),
  group("LangGraph", [["langgraph-intro", "What is LangGraph?"], ["langgraph-state", "State, nodes and edges"], ["langgraph-control", "Branches, loops and subgraphs"], ["langgraph-persistence", "Checkpoints and pauses"], ["langgraph-production", "Streaming, retries and production"], ["langgraph-deep", "LangGraph in full"]], { guide: "langgraph" }),
  group("Temporal", [["temporal-intro", "What is Temporal?"], ["temporal-basics", "Workflows, Activities, Workers"], ["temporal-reliability", "Retries, timeouts, undoing work"], ["temporal-messages", "Messages and long waits"], ["temporal-production", "Testing, changes and production"], ["temporal-ui", "A tour of the Web UI"], ["temporal-deep", "Temporal in full"]], { guide: "temporalio" }),
  group("Compare and choose", [["compare", "The same task, four ways"], ["versus", "Four comparisons explained"], ["together-two", "Two together: who does what"], ["together-three", "Three or four together"], ["choose", "Which ones do I need?"], ["project", "Build it yourself"]]),
  group("The story", [["story", "The Dragon Adoption Agency"]], { part: "The story" }),
  group("One framework", [["pydantic-ai", "Pydantic AI"], ["langchain", "LangChain"], ["langgraph", "LangGraph"], ["temporal", "Temporal"]], { part: "The story" }),
  group("Two together", [["pydantic-langchain", "Pydantic AI + LangChain"], ["langchain-langgraph", "LangChain + LangGraph"], ["pydantic-langgraph", "Pydantic AI + LangGraph"], ["pydantic-temporal", "Pydantic AI + Temporal"], ["langchain-temporal", "LangChain + Temporal"], ["langgraph-temporal", "LangGraph + Temporal"]], { part: "The story" }),
  group("Three together", [["pydantic-langgraph-temporal", "Pydantic AI + LangGraph + Temporal"], ["langchain-langgraph-temporal", "LangChain + LangGraph + Temporal"], ["pydantic-langchain-langgraph", "Pydantic AI + LangChain + LangGraph"], ["pydantic-langchain-temporal", "Pydantic AI + LangChain + Temporal"]], { part: "The story" }),
  group("All four", [["all-four", "All four together"], ["final-shift", "Your last day"]], { part: "The story" }),
];

export const PAGES = GROUPS.flatMap((g) => g.items.map((item, i) => ({ ...item, group: g, lesson: i + 1 })));
export const CHECKED = "2026-12-23"; // the day the guides were last compared with the installed versions
