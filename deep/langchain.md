# LangChain in depth

> Everything in LangChain’s official docs, in plain words: models, messages, tools, agents, every piece of middleware, memory, documents, MCP, web pages, tests, and Deep Agents, the ready-made agent built on top.

<div class="remember"><p><b>New to LangChain?</b> Read <a href="#langchain-intro">the five short lessons</a> first. This page is the reference you come back to. Every part ends with links to the official pages it is based on, and the last part lists every official page.</p></div>

## Four products with similar names

| Name | What it is | Take it when |
|---|---|---|
| **LangChain** | Building blocks and `create_agent`, an agent you shape with small add-ons | You want to build your own agent quickly |
| **LangGraph** | The engine below it: steps, saved state, pauses | You want to decide each step yourself |
| **Deep Agents** | A ready-made agent on top: files, helpers, skills, memory, summaries | The job is long and has many steps |
| **LangSmith** | A paid website with a free part: traces, tests, hosting | You want to see, measure or host what you built |

The first three are free and open source. The docs describe an agent as **model + harness**. The harness is everything around the model: the prompt, the tools and the rules. `create_agent` is a small harness that you extend. Deep Agents is a large one that is already filled.

LangChain comes as several packages. `langchain` has the agent, `langchain-core` the basic types, and each provider has its own, such as `langchain-openai`. Old parts, such as chains from before version 1, moved to `langchain-classic`.

Docs: langchain/overview, concepts/products, langchain/philosophy, langchain/component-architecture, langchain/install, langchain/quickstart

## Models

`init_chat_model` gives every provider the same form, so changing the model is changing a text.

```text
from langchain.chat_models import init_chat_model

model = init_chat_model("openai:gpt-6.1-sol", temperature=0, timeout=30, max_retries=6)
```

### Calling one

| Call | What you get |
|---|---|
| `invoke` | One full answer. `ainvoke` is the async form, as for all calls here |
| `stream` | The answer in pieces. Pieces can be added together to the full message |
| `batch` | Many answers. Your computer sends the calls at the same time. This is not a provider’s cheaper batch service |
| `batch_as_completed` | The same, each answer as soon as it is ready |
| `bind_tools` | A model that may ask for tools. You can force one tool, or forbid several at once |
| `with_structured_output` | An answer in your form: Pydantic, `TypedDict` or JSON Schema |

### Everything else a model can do

- **Settings:** `temperature`, `max_tokens`, `timeout`, `max_retries` and whatever is special for the provider. How often a model retries by itself differs: OpenAI and Anthropic twice, Google up to six times, Ollama never.
- **Profile:** `model.profile` says what a model can do, such as read images or how much text fits. LangChain uses it to choose how to get structured answers and when to summarise. It is data that may be wrong, and you can correct it.
- **Pictures, sound, video and files** go in as content blocks, and some models send them back.
- **Reasoning:** see the thinking of models that share it, and set how much they think.
- **Prompt caching:** many providers charge less for text they have just read. Some do it by themselves. Others need a mark in the prompt or a middleware.
- **Tools that run at the provider:** web search and code running, without a second call from you.
- **Speed limit:** `InMemoryRateLimiter` waits between calls. It counts calls, not words, and only within one program.
- **Models that change while running:** `configurable_fields` lets one call choose its model.
- **Local models** through Ollama and others, **your own address** through `base_url`, and services such as OpenRouter that stand in front of many providers.
- **Token counts** come with each answer, and `UsageMetadataCallbackHandler` adds them up for each model. Log probabilities are there if the provider gives them.
- **Errors** have common types, for example for a wrong key, a speed limit or a text that is too long. A refusal is not an error unless you ask: see `ModelRefusalMiddleware`.
- **Extra facts for a call:** `config` carries a name, tags, metadata and callbacks into the traces.

### Decision models

A newer kind of model answers fixed questions with probabilities and doesn’t write text. It is fast and good for choices inside a program. There are four kinds of question: `Noul` (yes or no), `Choice` (one from a list), `Score` (a place on a scale) and `Box` (where something is in a picture). LangChain’s model router and auto mode use one.

Docs: langchain/models, concepts/providers-and-models, langchain/decision-models, integrations/chat, integrations/decision_models

## Messages

A conversation is a list of messages.

| Message | Who speaks |
|---|---|
| `SystemMessage` | You, the developer: rules and role |
| `HumanMessage` | The person |
| `AIMessage` | The model: text, tool requests, token counts |
| `ToolMessage` | The result of a tool. `artifact` holds extra data for your program that the model never sees |

- You can also write `{"role": "user", "content": "Hi"}`, or give a plain text.
- `content` is what the provider sent, in its own form. `content_blocks` is the same thing in one form for all providers: text, reasoning, images, sound, video, files, tool calls, citations.
- A harness sometimes adds a human message nobody typed, such as a summary. Notification metadata marks these, so your page can hide them.
- Messages can be turned into plain data and back, to store them yourself.

Docs: langchain/messages

## Tools

A tool is a function the model may ask for. The name, the type hints and the docstring are what the model reads.

```py
from langchain.tools import ToolRuntime, tool

@tool
def find_order(order_id: str, runtime: ToolRuntime) -> str:
    """Look up an order by its number."""
    customer = runtime.context["customer"]     # the model can't see or change this
    return f"Order {order_id} of {customer}: delivered"
```

### What a tool can reach

`runtime: ToolRuntime` is filled in by LangChain and hidden from the model.

| `runtime.` | What it is |
|---|---|
| `state` | The messages and your own fields |
| `context` | Fixed values for this run: who is asking, connections |
| `store` | Long-term memory |
| `stream_writer` | Send progress to the live output |
| `execution_info` | Thread, run, which try |
| `server_info` | Assistant and signed-in user, on LangSmith |
| `config`, `tool_call_id` | Tags and callbacks, and the id of this request |

You can’t name your own arguments `config` or `runtime`.

### What a tool can return

- A text, for the model to read.
- An object, which the model reads as data.
- A `Command`, to change the state and give a message at once.
- Content blocks, for a picture or a file.
- With `return_direct=True`, the result goes straight to the person and the agent stops.

### More about tools

- A better form for the arguments: give `args_schema` a Pydantic model or JSON Schema.
- An error in a tool stops the agent, unless middleware catches it. See `ToolErrorMiddleware` and `ToolRetryMiddleware`.
- Give only the tools that fit the moment, with `wrap_model_call`. A tool found at run time also needs `wrap_tool_call` to run it.
- **Headless tools** have a description on the server, but run in the person’s browser, for example to ask for their location.
- **Ready-made tools** exist for web search, databases, browsers and more. **Server-side tools** run at the model’s provider.
- To use an app you already have, wrap its service functions as tools and leave its web part out.

Docs: langchain/tools, integrations/tools, langchain/runtime

## Agents: create_agent

An agent is a model that calls tools in a loop until it has an answer. `create_agent` builds that loop as a LangGraph graph.

```text
from langchain.agents import create_agent

agent = create_agent("openai:gpt-6.1-sol", tools=[find_order], system_prompt="You help customers.")
agent.invoke({"messages": [{"role": "user", "content": "Where is order 7?"}]})
```

| Argument | What it is for |
|---|---|
| `model` | A name or a model object |
| `tools` | Functions, tools, or the provider’s own tools as dictionaries |
| `system_prompt` | A text or a `SystemMessage` |
| `response_format` | The form of the final answer |
| `middleware` | Add-ons, in order |
| `state_schema` | Extra fields that the agent remembers. Must be a `TypedDict` based on `AgentState` |
| `context_schema` | The form of the fixed values for a run |
| `checkpointer`, `store` | Memory for one conversation, and for all |
| `cache`, `name`, `debug` | Reuse results, a name for use inside other agents, more output |
| `interrupt_before`, `interrupt_after` | Fixed stops, for debugging |

Because the result is a graph, you can put a whole agent into a bigger LangGraph graph as one node.

Docs: langchain/agents, langchain/runtime, langchain/context-engineering

## Answers in a fixed form

Give `response_format` a Pydantic model, a dataclass, a `TypedDict` or a JSON Schema. The result is in `structured_response`.

| You give | What happens |
|---|---|
| The type itself | LangChain picks the best way for this model |
| `ProviderStrategy(Type)` | The provider promises the form. The most reliable way, where it exists |
| `ToolStrategy(Type)` | The form is a tool the model must call. Works with every model that has tools |

- A JSON Schema must be wrapped in one of the two strategies.
- With `ToolStrategy`, a wrong answer is sent back to the model to correct. `handle_errors` changes the message, limits it to some errors, or turns it off.
- `ToolStrategy` accepts a choice of several types. If the model answers with two at once, it is asked again.
- For a plain model without an agent, `with_structured_output(…, include_raw=True)` gives you the error instead of raising it.

Docs: langchain/structured-output

## Middleware: where you change the loop

Middleware is code that runs at fixed places in the loop. It is the main idea of LangChain 1.

| Place | Runs | Good for |
|---|---|---|
| `before_agent` | Once, at the start | Check who is asking, load data |
| `before_model` | Before each model call | Shorten the messages, stop early |
| `wrap_model_call` | Around each model call | Retry, another model, other tools, another prompt |
| `wrap_tool_call` | Around each tool call | Check, retry, record, replace the result |
| `after_model` | After each answer | Check the answer, ask a person |
| `after_agent` | Once, at the end | Final check, save |

```py
from langchain.agents.middleware import AgentState, before_model, dynamic_prompt, wrap_tool_call

@before_model(can_jump_to=["end"])
def stop_long_chats(state: AgentState, runtime):
    if len(state["messages"]) > 100:
        return {"jump_to": "end"}

@dynamic_prompt
def greet(request) -> str:
    return f"You help {request.runtime.context['customer']}."

@wrap_tool_call
def log_tool(request, handler):
    print("calling", request.tool_call["name"])
    return handler(request)
```

- For several places or settings, write a class based on `AgentMiddleware`. It can also bring its own tools and its own state fields.
- With `[a, b, c]`: the `before` hooks run a, b, c. The `after` hooks run c, b, a. The `wrap` hooks nest, with `a` outermost.
- `jump_to` can go to `"end"`, `"tools"` or `"model"`.
- A `wrap` hook decides whether to call the real thing never, once or several times. To change the state from there, return an `ExtendedModelResponse` with a `Command`.
- `trace_policy` decides what a hook may write into traces.

Docs: langchain/middleware/overview, langchain/middleware/custom, langchain/context-engineering

## Every ready-made middleware

### When something fails

| Middleware | What it does |
|---|---|
| `ToolErrorMiddleware` | Turns a tool’s error into a message that the model can react to |
| `ToolRetryMiddleware` | Runs a failed tool again: 2 more times by default, each wait twice as long, up to 60 seconds |
| `ModelRetryMiddleware` | The same for model calls |
| `ModelFallbackMiddleware` | Tries other models in order |
| `ModelRefusalMiddleware` | Raises an error when the model refuses, so you don’t mistake a refusal for an answer |

### Limits and choices

| Middleware | What it does |
|---|---|
| `ModelCallLimitMiddleware` | A maximum of model calls, for one run or the whole conversation. Then it ends or raises |
| `ToolCallLimitMiddleware` | The same for all tools or one tool. By default the model is told and goes on |
| `ModelRouterMiddleware` | A decision model picks the model for each run |
| `LLMToolSelectorMiddleware` | A small model first picks the tools that fit |
| `ToolSearchMiddleware` | The model searches for tools instead of getting all of them (beta) |
| `ProviderToolSearchMiddleware` | The same, with the provider’s own search |

### Keeping the text short

| Middleware | What it does |
|---|---|
| `SummarizationMiddleware` | Replaces old messages with a summary at a limit you set, and keeps the last 20 by default |
| `ContextEditingMiddleware` | Empties old tool results and keeps the newest |

### Safety and people

| Middleware | What it does |
|---|---|
| `HumanInTheLoopMiddleware` | Asks a person before chosen tools run |
| `AutoModeMiddleware` | A decision model judges the risk of each tool call and blocks the risky ones |
| `PIIMiddleware` | Finds e-mail addresses, card numbers, IP and MAC addresses, web addresses, or your own pattern. It can remove, mask, hash or block them, in input, tool results and output |

### Abilities

| Middleware | What it does |
|---|---|
| `TodoListMiddleware` | A to-do list the agent keeps, through a tool `write_todos` |
| `ShellToolMiddleware` | One lasting command line. Choose where it runs: on this computer, in Docker, or limited by the Codex sandbox. Only Docker or a real sandbox is safe for code you don’t trust |
| `FilesystemFileSearchMiddleware` | Finds files by name and by content |
| `FilesystemMiddleware` | Files to read, write and change (from Deep Agents) |
| `SubAgentMiddleware` | Helpers with their own conversation (from Deep Agents) |
| `RubricMiddleware` | A judge checks the result against your list and sends it back, 3 times at most by default (from Deep Agents) |
| `LLMToolEmulator` | For tests: a model pretends to be your tools |

Some providers add their own: Anthropic (prompt caching, command line, text editor, memory, file search), AWS (prompt caching) and OpenAI (content checks). Other people share more in the integrations list. Read their code before you trust them.

Docs: langchain/middleware/built-in, integrations/middleware

## Rules and people

### Guardrails

A guardrail is a check that doesn’t depend on the model being good. There are two kinds. **Fixed** checks, such as a word list or a pattern, are quick, cheap and predictable. **Model** checks understand meaning, but cost time and money. Put them before the agent, after it, or around tools, and use several.

### Asking a person

```py
from langchain.agents.middleware import HumanInTheLoopMiddleware

ask_first = HumanInTheLoopMiddleware(
    interrupt_on={
        "refund": {"allowed_decisions": ["approve", "edit", "reject"]},
        "find_order": False,
    },
    interrupt_mode="per_call",
)
```

| Answer | What happens |
|---|---|
| `approve` | The tool runs as asked |
| `edit` | It runs with changed arguments. Change little, or the model gets confused |
| `reject` | It doesn’t run, and the model hears why |
| `respond` | The person’s words become the tool’s result. For tools that ask a question, not for saying no |

- You need a checkpointer, and the same `thread_id` when you continue.
- `when` lets you ask only for some calls, for example refunds above £50.
- **`"batched"`**, the default, stops once for all requests of a turn. Your answers must be in the same order.
- **`"per_call"`** stops for each request alone. Each has an id and a form that your answer is checked against, other tools can go on, and you can answer one now and one later.

Docs: langchain/guardrails, langchain/human-in-the-loop, concepts/human-in-the-loop

## Memory

- **One conversation:** give `create_agent` a `checkpointer` and call it with a `thread_id`. In real use, save to a database.
- **Your own fields:** add them with `state_schema`, and read or change them from tools and middleware.
- **Long conversations:** trim before the call, delete with `RemoveMessage`, or summarise. After a cut, a tool’s result must still follow the request it answers.
- **All conversations:** give a `store`. Tools read and write it through `runtime.store`.

The docs use the words **context engineering** for the art of giving the model the right things: which prompt, messages, tools, model and answer form it gets for this one call, what tools may read and write, and what happens between calls. Most agents that fail do so because of missing or wrong context, not a weak model.

Docs: langchain/short-term-memory, langchain/long-term-memory, langchain/context-engineering, concepts/memory, concepts/context, integrations/long-term-memory, integrations/checkpointers

## Live output

`stream()` works as in LangGraph. Four modes matter for agents:

| Mode | You get |
|---|---|
| `updates` | One piece after each step |
| `messages` | The words and tool requests as they are written |
| `values` | The full state after each step |
| `custom` | What your tools send with `get_stream_writer()` |

Use `version="v2"` so that every piece has the same form. The docs show how to read thinking, tool requests that are still being written, pauses, and which helper is speaking (`lc_agent_name`). The older `stream_events(version="v3")` still works, and there is a guide for moving away from it.

Docs: langchain/streaming, migrate/event-streaming

## Your documents: search and RAG

A model doesn’t know your documents. **RAG** means: find the right passages, then let the model answer from them.

### The parts

| Part | What it does | In LangChain |
|---|---|---|
| Loader | Reads a source | More than a hundred loaders, or your own code |
| `Document` | One text with facts about it | `page_content`, `metadata`, `id` |
| Splitter | Cuts it into passages | `RecursiveCharacterTextSplitter` and others |
| Embeddings | Turn a text into numbers that stand for its meaning | One package for each provider |
| Vector store | Keeps and compares them | In memory, PostgreSQL, Chroma, Pinecone and many more |
| Retriever | Anything that takes a question and gives documents | `store.as_retriever()` or an outside service |

### Cutting well

- Small passages match better. Large ones explain more. Begin with an overlap of 10 to 20 percent.
- Start with the recursive splitter. Measure in tokens if your embedding model has a limit.
- Cut Markdown, web pages and code along their own structure, or cut where the meaning changes.
- Search small passages but hand the model the larger part around them.
- Keep the source, the section and the position with each passage.

### Finding better

| What goes wrong | What helps |
|---|---|
| Results from the wrong year or customer | Filter by metadata first |
| The words of the question differ from the text | Rewrite the question, split it, or ask it in several ways |
| Exact names or codes are missed | Search by meaning **and** by word |
| Five results say the same | Maximal marginal relevance: pick results that differ |
| The right one is there, but low | Rerank: a second model sorts the results. This often helps most |

### Three ways to put it together

| Way | How | Good to know |
|---|---|---|
| Two steps | Always search, then answer | Quick and predictable |
| Agent | The model decides when to search | Flexible, waiting time varies |
| Mixed | Search, check the results, perhaps search again | Best quality control |

A document can contain instructions written by an attacker. No wording of your prompt fully prevents that, so limit what the agent may do.

Docs: deepagents/retrieval, deepagents/rag, langchain/knowledge-base, langchain/chunking, langchain/retrieval-optimization, integrations/document_loaders, integrations/splitters, integrations/embeddings, integrations/vectorstores, integrations/retrievers

## MCP: tools from other programs

**MCP** is a common way for programs to offer tools to models. Since LangChain 1.4 it is inside the main package: `pip install "langchain[mcp]"`.

```text
from langchain.mcp import MCPAdapter

async with MCPAdapter("https://shop.example/mcp") as shop:
    agent = create_agent(model, tools=await shop.list_tools())
    await agent.ainvoke({"messages": [{"role": "user", "content": "Is Dune in stock?"}]})
```

- **Where the server is:** a web address, a local script, or an object in the same program. `MCPAdapter` sees which one it is.
- **Several servers:** an `MCPConfig` dictionary joins them behind one connection and puts the server’s name before each tool. A `ClientGroup` keeps them apart, each with its own sign-in.
- **Sign-in:** a fixed key, the full OAuth way with `"oauth"`, or a different sign-in for each person.
- **Results:** text and pictures go to the model, structured data goes into `artifact`, and an error becomes a message with the status `error`.
- **Hints:** a server can say that a tool only reads or that it destroys something. Use these to decide when to ask a person. They are promises by the server, not proof.
- **Questions from the server** (elicitation) become a LangGraph pause.
- **In real use:** look up the tools for each run, but share connections and cache the list.
- **Not covered:** prompts, resources and requests to use your model (sampling). Use the FastMCP client for those.

The old package `langchain-mcp-adapters` is replaced, and there is a guide for moving.

Docs: langchain/mcp, langchain/mcp/connections, langchain/mcp/tools, langchain/mcp/auth, migrate/langchain-mcp-adapters

## Several agents

One agent with good tools is often enough. The docs give three reasons for more: too much for one context, teams that work apart, and work that can happen at the same time.

| Pattern | How it works | Good for |
|---|---|---|
| **Subagents** | A main agent calls others as if they were tools | Several areas, one place in control |
| **Handoffs** | A tool changes who is active, or which step it is | Talks that go through stages |
| **Skills** | One agent loads special instructions when it needs them | Many topics, one voice |
| **Router** | One step sorts the question and asks one or more agents | Clear areas, answers at the same time |
| **Custom workflow** | Your own LangGraph graph, with agents as steps | Fixed steps mixed with free ones |

- **Subagents** start fresh each time by default, so they don’t remember the last request. Decide what each gets and gives back. They can also run in the background: start, ask how far, fetch the result.
- **Handoffs** can be one agent whose middleware changes its prompt and tools, which is simpler, or several graphs. When control moves, the messages must stay valid: a request and its answer belong together.
- **Skills** keep the prompt small, but what is loaded stays in the conversation.
- **Router** has no memory by itself. For a conversation, use it as a tool of a talking agent.

Four long examples show a personal assistant, customer support in stages, a database helper with skills, and a search over several sources. `langgraph-supervisor` is no longer maintained. Use subagents.

Docs: langchain/multi-agent, langchain/multi-agent/subagents, langchain/multi-agent/handoffs, langchain/multi-agent/skills, langchain/multi-agent/router, langchain/multi-agent/custom-workflow, langchain/multi-agent/subagents-personal-assistant, langchain/multi-agent/handoffs-customer-support, langchain/multi-agent/skills-sql-assistant, langchain/multi-agent/router-knowledge-base

## Deep Agents: the ready-made harness

`create_deep_agent` is `create_agent` with the usual add-ons for long work already in place. The package is `deepagents`. It is before version 1, so details can change.

```text
from deepagents import create_deep_agent

agent = create_deep_agent(model="openai:gpt-6.1-sol", tools=[find_order], system_prompt="You run a bookshop.")
```

### What is inside from the start

- **Files.** Tools `ls`, `read_file`, `write_file`, `edit_file`, `delete`, `glob`, `grep`, and `execute` if there is a place to run commands.
- **Helpers.** A tool `task`, and one general helper that is always there unless you turn it off.
- **Short context.** A tool result of more than 20,000 tokens goes into a file, and the model sees where it is and its first ten lines. At about 85 percent of what fits, old messages become a summary.
- **Repair** of tool requests that were cut off, prompt caching where the model has it, and an error when a model refuses.
- **Not on by itself:** the to-do list. Since version 0.7 you add `TodoListMiddleware` yourself.

Your own middleware is added after these. If it has the same name as one of them, it takes its place.

### Where files live: backends

| Backend | Files are | Good to know |
|---|---|---|
| `StateBackend` | In the conversation’s state | The default. Gone in the next conversation |
| `FilesystemBackend` | On your disk | `virtual_mode=True` keeps the agent inside one folder |
| `LocalShellBackend` | On your disk, with commands | No protection at all |
| `StoreBackend` | In a LangGraph store | Stays between conversations. Give each person their own namespace |
| `ContextHubBackend` | In a LangSmith repository | Has versions |
| A sandbox | On a separate machine | For code you don’t trust |
| `CompositeBackend` | In several places | For example `/memories/` in a store, the rest in the state |

`permissions` says which paths may be read and written, or need a person’s yes. The first rule that fits wins, and **what no rule covers is allowed**. The rules cover the file tools only, not commands, your own tools or MCP.

### Running code

| | Sandbox | Interpreter |
|---|---|---|
| Runs | Any command on a separate machine | Small JavaScript programs, in memory |
| Good for | Tests, packages, data work | Calling many tools in one step, and keeping results out of the conversation |

There are dozens of sandbox providers, such as LangSmith, Modal, Daytona, E2B, Runloop and Vercel. Use one for each conversation, or share one. Best keep secrets outside: let a tool on your side make the call. A sandbox protects your computer, but an agent that was tricked can still send out what is inside, unless the network is closed.

The interpreter can call tools you list (`ptc`), read files, and start helpers in loops. Its memory lasts for a conversation, a turn or one call.

### Helpers in depth

- A **normal helper** sees only its task. Give it a name, a clear description, its own prompt, and if you like its own tools, model, skills or answer form.
- A **forked helper** also gets the whole conversation so far.
- A **compiled helper** is any LangGraph graph.
- An **async helper** works in the background on a server. The main agent gets five tools to start, check, change, cancel and list such work.
- **Dynamic helpers** are started from interpreter code: sort then act, spread out and join, let others check, a contest, or repeat until nothing new comes.

### Knowledge: memory and skills

- **Memory** is a file such as `AGENTS.md` that is always read at the start. The agent can change it, unless you forbid it. Decide who shares it: everybody, one person or one organisation. Never let one person write what others will read as instructions.
- **Skills** are folders with a `SKILL.md`. The agent sees only name and description until it needs one. A skill can hold scripts and texts, and can bring its own tools.

### More parts

| Part | What it does |
|---|---|
| `interrupt_on` | Ask a person before a tool, as in LangChain. Helpers follow the same rules unless you change them |
| `RubricMiddleware` | A judge checks the result against your list until it is good, or the maximum is reached |
| Profiles | Settings for one model or provider: prompt, hidden tools, extra middleware. They can come from a file or a package |
| Pictures and files | `read_file` shows images, sound, video and documents to models that can read them |
| Browser | Through Stagehand, Playwright or Chrome in a sandbox. Never give it accounts it doesn’t need |
| Streaming | `subgraphs=True` shows each helper’s work, with a name for each |
| ACP | Use your agent inside an editor such as Zed |
| AG-UI | Use it with web pages that speak that protocol |

### Before real use

The docs’ list for production: give each run a `thread_id` and a context, sign people in and keep their data apart, use async tools, save state in a database, choose who shares memory, use a sandbox and not your own disk, set limits, retries and other models, and remove private data. The recommended place to run it is LangSmith, but you can build an image and run it yourself.

The docs also compare Deep Agents with other harnesses on public tests and with the Claude Agent SDK: Deep Agents works with every model and many places to run, the Claude SDK is made for Claude.

Docs: deepagents/overview, deepagents/quickstart, deepagents/customization, deepagents/tools, deepagents/models, deepagents/profiles, deepagents/backends, integrations/backends, deepagents/permissions, deepagents/sandboxes, integrations/sandboxes, deepagents/interpreters, deepagents/subagents, deepagents/async-subagents, deepagents/dynamic-subagents, deepagents/context-engineering, deepagents/memory, deepagents/skills, deepagents/rubric, deepagents/multimodal, deepagents/browser-use, deepagents/human-in-the-loop, deepagents/fault-tolerance, deepagents/streaming, deepagents/acp, deepagents/ag-ui, deepagents/going-to-production, deepagents/comparison, deepagents/benchmarks

### Longer examples in the docs

A research agent, a data analyst, a writer with skills, a search over documents, and a data agent built piece by piece from `create_agent`, which shows well what each part adds.

Docs: deepagents/deep-research, deepagents/data-analysis, deepagents/content-builder, langchain/deep-agent-from-scratch, langchain/sql-agent

## Web pages for your agent

`useStream` connects a page to a running agent, for React, Vue, Svelte and Angular. It works with a local server and with a hosted one.

| You want to show | Page in the docs |
|---|---|
| Text with headings and code, safely cleaned | [Markdown messages](langchain/frontend/markdown-messages) |
| The model’s thinking, folded away | [Reasoning tokens](langchain/frontend/reasoning-tokens) |
| A card for each tool, with waiting and error states | [Tool calling](langchain/frontend/tool-calling) |
| An answer in a fixed form as a table or card | [Structured output](langchain/frontend/structured-output) |
| An approval form | [Human in the loop](langchain/frontend/human-in-the-loop) |
| Tools that run in the browser | [Headless tools](langchain/frontend/headless-tools) |
| Editing a message and trying another way | [Branching chat](langchain/frontend/branching-chat) |
| Several messages in a row, waiting their turn | [Message queues](langchain/frontend/message-queues) |
| Closing the page and coming back to a running answer | [Join and rejoin](langchain/frontend/join-rejoin) |
| Every saved moment, to go back to | [Time travel](langchain/frontend/time-travel) |
| Helpers of a Deep Agent and their progress | [Subagent streaming](deepagents/frontend/subagent-streaming) |
| The agent’s to-do list | [Todo list](deepagents/frontend/todo-list) |
| Files and changes, as in a code editor | [Sandbox](deepagents/frontend/sandbox) |

**Generative UI** means that the agent chooses what is shown. There are three grades. **Controlled:** you make the parts and the agent picks one. **Declarative:** the agent describes a page from a list of allowed parts. **Open-ended:** the page comes from outside, for example from an MCP server, and must run in a closed frame. More freedom needs more protection.

For the look, you can use AI Elements, assistant-ui, CopilotKit or OpenUI.

Docs: langchain/frontend/overview, langchain/ui, langchain/frontend/generative-ui-overview, langchain/frontend/controlled-generative-ui, langchain/frontend/declarative-generative-ui, langchain/frontend/open-ended-generative-ui, deepagents/frontend/overview, langchain/frontend/integrations/overview, langchain/frontend/integrations/ai-elements, langchain/frontend/integrations/assistant-ui, langchain/frontend/integrations/copilotkit, langchain/frontend/integrations/openui

## Voice

The docs build a phone order desk from three parts in a row: speech to text, the agent, text to speech. All three work on small pieces at the same time, so the answer begins early. This “sandwich” lets you choose each part and use any model. The other way is one model that hears and speaks, which sounds more natural but gives less choice.

Docs: langchain/voice-agent

## Testing and looking inside

| Kind | How |
|---|---|
| Unit tests | `GenericFakeChatModel` or `FakeListChatModel` gives fixed answers. `InMemorySaver` for memory |
| Tests with real services | Keep them apart, check the form and not the words, use small models, and record web calls to replay them |
| Evals | The package `agentevals` compares the **path**: which tools, in which order. Modes: `strict`, `unordered`, `subset`, `superset`. Or let a model judge |

**LangSmith** records every step when you set `LANGSMITH_TRACING=true` and a key. You can record only some runs, and add tags and facts. **Studio** shows an agent on your computer as a drawing you can step through.

Docs: langchain/test, langchain/test/unit-testing, langchain/test/integration-testing, langchain/test/evals, langchain/observability, langchain/studio, langchain/deploy

## Providers and other packages

LangChain’s greatest strength is the number of things it connects to: more than a thousand packages. A provider’s package can hold models, embeddings, tools and stores together. Anybody can write one, and there are standard tests to check it.

| Provider | Page |
|---|---|
| OpenAI, Anthropic, Google | [OpenAI](integrations/providers/openai), [Anthropic](integrations/providers/anthropic), [Google](integrations/providers/google) |
| AWS, Microsoft, NVIDIA | [AWS](integrations/providers/aws), [Microsoft](integrations/providers/microsoft), [NVIDIA](integrations/providers/nvidia) |
| Open models | [Ollama](integrations/providers/ollama), [Hugging Face](integrations/providers/huggingface), [Groq](integrations/providers/groq), [Fireworks](integrations/providers/fireworks) |
| Others | [Vercel AI Gateway](integrations/providers/vercel-ai-gateway), [Browserbase](integrations/providers/browserbase), [all providers](integrations/providers/all_providers) |

Docs: integrations/providers/overview, contributing/overview, contributing/integrations-langchain, contributing/implement-langchain, contributing/publish-langchain, contributing/standard-tests-langchain, contributing/code, contributing/documentation, contributing/comarketing

## Errors, safety and versions

| Error | What it usually means |
|---|---|
| `INVALID_PROMPT_INPUT` | The prompt misses a value or has an extra one |
| `INVALID_TOOL_RESULTS` | A tool request and its result don’t fit together |
| `MESSAGE_COERCION_FAILURE` | A message has a form LangChain doesn’t know |
| `MODEL_AUTHENTICATION` | The key is missing or wrong |
| `MODEL_NOT_FOUND` | The name is wrong, or your account can’t use the model |
| `MODEL_RATE_LIMIT` | Too many calls |
| `OUTPUT_PARSING_FAILURE` | The answer wasn’t in the form you asked for |

- **Safety:** give each tool the smallest rights it needs, assume that anything it can do may happen, and use several layers of protection.
- **Versions:** 1.0 is a long-term version of LangChain and LangGraph. A new middle number adds features without breaking, the first number may break. Things marked beta or alpha may change, and so may Deep Agents.
- **Coming from before 1.0:** `create_react_agent` becomes `create_agent`, `prompt` becomes `system_prompt`, hooks become middleware, and old parts are in `langchain-classic`. `langchain` 1.5 and newer needs Python 3.11.

| Came with | Feature |
|---|---|
| 1.1 | Model profiles, retry and moderation middleware |
| 1.4 | MCP inside LangChain, and `per_call` approval (1.4.6) |
| 1.5 | Decision models, model router, auto mode |
| 1.6 | Tool search (beta) |
| 1.7 | Private data removed from the output before it is streamed |

Docs: common-errors, security-policy, versioning, release-policy, releases/changelog, releases/langchain-v1, migrate/langchain-v1, langchain/get-help, learn, reference/overview

## LangSmith, in short

LangSmith is a separate product with more than 1,400 pages of its own docs, so this course only names its parts: traces, tests and datasets, a place for prompts, alerts and costs, the Agent Server that hosts graphs, and Managed Agents that runs Deep Agents for you. Its docs begin at [docs.langchain.com/langsmith](https://docs.langchain.com/langsmith/home).

## Every official page

These are all the pages about LangChain, Deep Agents and their integrations in the official docs on 23 December 2026. LangGraph’s pages are in [LangGraph in depth](#langgraph-deep). The page for a single integration is reached from the lists above.

@index
