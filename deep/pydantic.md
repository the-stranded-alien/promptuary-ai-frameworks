# Pydantic AI in depth

> Everything in Pydantic AI’s official docs, in plain words: the agent, tools, answers, capabilities, the harness with files, helpers, memory and safety, running for days, voice, graphs, tests and tracing.

<div class="remember"><p><b>New to Pydantic AI?</b> Read <a href="#pydantic-intro">the first lessons</a>. This page is the reference you come back to. Every part ends with links to the official pages it is based on, and the last part lists every official page.</p></div>

## What Pydantic AI is today

Pydantic AI began as a library for agents with typed answers. It has grown into a **family** that can cover a whole project:

| Part | What it is | Install |
|---|---|---|
| **Pydantic AI** | The agent: models, tools, answers, memory, voice | `pydantic-ai` |
| **Pydantic AI Harness** | More than 90 ready-made abilities: files, commands, helpers, memory, planning, safety, sandboxes | `pydantic-ai-harness` |
| **Pydantic Graph** | Processes made of steps and arrows | Comes along |
| **Pydantic Evals** | Tests that measure how good answers are | `pydantic-evals` |
| **Pax** | A coding agent in the terminal, ready to use | `uv tool install pydantic-ai-pax` |
| **Logfire** | A website that shows each run (paid, with a free part) | `logfire` |

All except Logfire are free and open source (MIT).

<div class="remember"><p><b>Do I need another framework?</b> Usually not. Memory, approval, helpers, planning, sandboxes and continuing after a crash are all here. Choose <a href="#langgraph-deep">LangGraph</a> if you want its saved graph with time travel, and <a href="#langchain-deep">LangChain</a> for its large collection of connections. Both also work beside Pydantic AI.</p></div>

You can use it in many forms: from your code, in the terminal, as a web chat, over AG-UI or the Vercel AI protocol, inside an editor, by voice, or as a GitHub job.

Docs: overview, overview/install, overview/interfaces, overview/built-with, overview/help, harness, comparisons/overview

## The agent

An agent is a model with instructions, tools and a form for its answer. Its type says which dependencies it needs and what it returns, so your editor finds mistakes before you run it.

```py
from dataclasses import dataclass
from pydantic import BaseModel
from pydantic_ai import Agent, RunContext

@dataclass
class Shop:
    customer: str
    orders: dict[str, str]

class Reply(BaseModel):
    text: str
    refund: bool

desk = Agent(
    "test",  # in real use, for example "anthropic:claude-sonnet-5-5"
    deps_type=Shop,
    output_type=Reply,
    instructions="You help customers of a bookshop.",
)

@desk.instructions
def who(ctx: RunContext[Shop]) -> str:
    return f"The customer is {ctx.deps.customer}."

@desk.tool
def find_order(ctx: RunContext[Shop], order_id: str) -> str:
    """Look up an order by its number."""
    return ctx.deps.orders.get(order_id, "no such order")
```

### Five ways to run it

| Call | Use it for |
|---|---|
| `run()` | The normal async way |
| `run_sync()` | Scripts without `async` |
| `run_stream()` | The final answer, word by word. Also `run_stream_sync()` |
| `run_stream_events()` | Everything that happens, as events |
| `iter()` | Step by step, with your own code between the steps |

The first four also exist as methods that take the same settings. A run can get a `timeout`, limits, extra tools, other instructions or another model, only for this one time. `agent.override(…)` changes these for a block of code, which is good for tests.

### Instructions or system prompt?

Use **instructions**. They belong to the agent and are sent fresh each time. A `system_prompt` becomes part of the conversation, so a second agent that continues it sees the first one’s prompt.

### Dependencies

Things your tools need, such as a database or the customer’s id, go in with `deps=`. The model never sees them.

### Limits, errors and stopping

`UsageLimits` can limit model requests, tool calls, tokens, tokens of one request, and **cost**. A `CancellationToken` stops a run from outside, for example with a Stop button. You get the messages so far, so the person can go on later. Errors have clear types: `UsageLimitExceeded`, `RunTimedOut`, `UnexpectedModelBehavior`, and others for each layer.

### Your own events

A tool that works for a long time can send a `CustomEvent`, such as “12 of 40 files read”. The person sees it, the model doesn’t.

### An agent from a file

`Agent.from_file()` reads an agent from YAML or JSON: model, instructions with places to fill in, abilities and answer form. People who don’t write Python can then change it.

Docs: core-concepts/agent, core-concepts/dependencies, core-concepts/agent-spec, examples/setup, examples/getting-started/pydantic-model, examples/getting-started/weather-agent, examples/conversational-agents/bank-support

## What goes in

- **Pictures, sound, video and documents:** as an address (`ImageUrl`, `DocumentUrl`…), as bytes (`BinaryContent`), or as a file you uploaded to the provider (`UploadedFile`). If a model can’t read a kind of file, the `FileUnderstanding` ability lets another model describe it.
- **Text with a mark for caching**, so the provider charges less the next time.
- **Whose words are these?** The docs name four voices: **system** (you), **user**, **data** and **tool**. Authority only goes down. A web page that a tool fetched has none. Pydantic AI marks such text, so the model knows. This is a help, not a protection.

Docs: core-concepts/input, core-concepts/authority, capabilities/file-understanding

## What comes out

`output_type` can be a Pydantic model, a dataclass, a simple type, a list of several types to choose from, a function, or an image. Pydantic checks the answer. If it is wrong, the model gets the error and tries again.

| Way | How it works | When |
|---|---|---|
| `ToolOutput` (default) | The form is a tool that the model calls | Works almost everywhere |
| `NativeOutput` | The provider promises the form | If the provider has it |
| `PromptedOutput` | The form is explained in the prompt | Models without tools |
| `TextOutput` | A function of yours reads the text | Your own format |

- **Output functions:** the model’s answer is the argument of your function, and the run ends with its result. Good for handing over to another agent.
- **Output validators:** your own check, also with a database. `raise ModelRetry("…")` sends the answer back.
- `end_strategy` says what happens to other tool calls when a final answer is already there.
- **Choices you only know while it runs:** `Choices` lets the model pick from a list you just made, such as the search results on the screen.
- **Pictures as the answer:** `output_type=BinaryImage`.
- `validation_context` hands your checks extra data, such as the list of valid order numbers.
- **Cut off?** When the longest answer is reached, plain text is returned as it is. Look at `finish_reason`: `"length"` means there was more.
- Answers can stream while they are being written, already checked in part.
- **Citations** link a part of the text with its source, in one form for all providers.

Docs: core-concepts/output, core-concepts/citations, examples/data-analytics/sql-gen, examples/streaming/stream-whales, examples/streaming/stream-markdown, harness/dynamic-output

## Tools

`@agent.tool` gets the run’s context, `@agent.tool_plain` doesn’t. The type hints become the form, and the docstring explains it.

| You want | You use |
|---|---|
| The model to try again with a better argument | `raise ModelRetry("Order numbers have 6 digits")` |
| To say that it failed, without asking for another try | `raise ToolFailed("…")` |
| To return data for your program too, or pictures | `ToolReturn(return_value=…, content=…, metadata=…)` |
| A person to agree first | `requires_approval=True` |
| To check arguments before that question is asked | `args_validator` |
| To show or change a tool only sometimes | `prepare` |
| A time limit | `timeout` on the tool, or `tool_timeout` for all |
| One at a time | `sequential=True` |
| To force or forbid tools | `tool_choice` |
| Not to load it until the model searches for it | `defer_loading=True` |
| The provider to allow only fitting arguments | `strict=True`, if the provider has it |
| The model to know what comes back | `include_return_schema=True` |
| To say what kind it is | `annotations`: only reads, destroys, safe to repeat, and more |

Several tools in one turn run at the same time, with a limit if you want.

### Toolsets: tools as a group

A toolset is a collection you can reuse and change: join several (`CombinedToolset`), hide some (`filtered`), rename, put a prefix before names, ask for approval, or load later. A toolset can also be made fresh for each run. An `ExternalToolset` holds tools that another program runs, such as buttons in your web page.

### Deferred tools: results that come later

Some calls can’t finish now: a person must agree, or an outside program does the work. The run **ends** with a `DeferredToolRequests` object. You save it, wait as long as you like, and start again with `DeferredToolResults`. If the answer is near, `HandleDeferredToolCalls` settles it without ending the run.

### Tools that already exist

| Kind | Examples |
|---|---|
| **Native**, run by the model’s provider | Web search, X search, reading a page, running code, images, memory, computer, file search, MCP, asking a stronger model |
| **Common**, run by you | DuckDuckGo, Tavily, reading a page |
| **From others** | LangChain’s tools with `tool_from_langchain` |

Docs: tools-toolsets/tools, tools-toolsets/tools-advanced, tools-toolsets/toolsets, tools-toolsets/deferred-tools, tools-toolsets/native-tools, tools-toolsets/common-tools, tools-toolsets/third-party-tools

## MCP

With **MCP**, tools come from other programs.

- **Use a server:** the `MCP` ability takes an address or a local program. The provider can call it for you, or your program does. It covers tools, resources, sign-in with OAuth, and servers from a config file.
- **Questions back (elicitation):** a server can ask the person for something it still needs, while one of its tools runs.
- **Borrowing your model (sampling):** a server can ask your program to call a model for it. So it needs no key of its own.
- **Long tasks:** a server can turn a call into a background task, and the agent waits for the result.
- **MCP Apps:** a tool can bring a small web page with it. AG-UI and Vercel AI pass it on to your own page.
- **Many servers:** give the known list of tools with `tools=`, and it connects only when one is used.
- **Be a server:** put an agent inside a tool of a FastMCP server, and other programs can use it. It can borrow the caller’s model (sampling).

Docs: mcp/overview, mcp/client, mcp/server, capabilities/mcp

## Capabilities: abilities you plug in

A **capability** is one thing that can bring instructions, tools, settings and code around every step. You give an agent a list of them. This is the main idea of version 2.

```py
from pydantic_ai.capabilities import Hooks, RetryOnModelErrors, Thinking

hooks = Hooks()

@hooks.on.before_tool_execute
async def log(ctx, *, call, tool_def, args):
    print("calling", call.tool_name)
    return args

careful = Agent("test", capabilities=[Thinking(), RetryOnModelErrors(), hooks])
```

### The ones in the main package

| Ability | What it does |
|---|---|
| [`Thinking`](capabilities/thinking) | How much the model should think, in one form for all providers |
| [`WebSearch`](capabilities/web-search), [`WebFetch`](capabilities/web-fetch), [`XSearch`](capabilities/x-search) | Search or read pages with the provider’s tool, or with a local one if there is none |
| [`ImageGeneration`](capabilities/image-generation) | Make pictures |
| [`ToolSearch`](capabilities/tool-search) | Many tools, but the model only sees those it looks for |
| [`Caching`](capabilities/caching) | Mark the prompt so the provider charges less |
| [`CompactionThreshold`, `NativeCompaction`](capabilities/compaction) | Shorten the conversation at a limit you set |
| [`ModelFallback`](capabilities/model-fallback) | Another model if the first fails |
| [`RetryOnModelErrors`](capabilities/retry-on-model-errors) | Ask again after a short trouble |
| [`SelectModel`](capabilities/select-model), [`ResolveModelId`](capabilities/resolve-model-id), [`ModelFromCredentials`](capabilities/model-from-credentials) | Choose the model for each request, translate your own names, or take what there is a key for |
| [`ModelInstructions`](capabilities/model-instructions) | Extra instructions for some models only |
| [`ProcessHistory`](capabilities/process-history), [`ReinjectSystemPrompt`](capabilities/reinject-system-prompt) | Change what the model sees of the conversation |
| [`PrepareTools`](capabilities/prepare-tools), [`PrefixTools`](capabilities/prefix-tools), [`SetToolMetadata`](capabilities/set-tool-metadata), [`IncludeToolReturnSchemas`](capabilities/include-tool-return-schemas) | Change tools before the model sees them |
| [`HandleDeferredToolCalls`](capabilities/handle-deferred-tool-calls) | Settle approvals inside the run |
| [`ProcessEventStream`](capabilities/process-event-stream) | Look at events as they pass |
| [`Instrumentation`](capabilities/instrumentation) | Send traces |
| [`RaiseContentFilterError`](capabilities/raise-content-filter-error) | An error when the provider blocks an answer |
| [`UseThreadExecutor`](capabilities/thread-executor) | Your own threads for tools that aren’t async |

### Hooks

`Hooks` lets you add code before, after or around: the run, each step, each model request, checking and running a tool, and checking and handling the answer. There are also hooks for errors in each place. Several abilities nest like layers, and each can say where it wants to be.

### Your own

Write a class based on `AbstractCapability`, or a `Capability` from parts. It can be loaded only when the model needs it (**on demand**), saved in an agent file, and shared as a package.

Docs: capabilities/overview, core-concepts/hooks, capabilities/custom, capabilities/on-demand, capabilities/third-party, guides/extensibility

## Conversations and memory

- **Continue a conversation:** `message_history=result.all_messages()`, or `conversation=result.conversation`, which also carries usage and open approvals.
- **Save it:** `ConversationTypeAdapter` turns it into JSON and back. A `ConversationStore` does this for you, with SQLite, PostgreSQL or MongoDB from the harness.
- **Another model can go on** with the same messages.
- **New messages during a run:** `enqueue` puts them in line, so a person can say “also check the price” while the agent works.
- **Two numbers:** each run has a `run_id`. All runs of one conversation share a `conversation_id`, so you can find them again.
- **Broken conversations are mended:** if a run stopped in the middle, a tool call may have no result. It is repaired before the next request.
- **Messages from a browser** can be made up. Clean them with `sanitize_messages`, or load the real ones from your store.
- **Shorten:** with compaction (see below) or your own function in `ProcessHistory`. A tool’s result must stay together with its request.

There are three things you may want to save: the **conversation** (to go on talking), the **run** (to go on after a crash) and **facts** (memory for later). Each has its own tool, and the docs explain which to choose.

Docs: core-concepts/message-history, core-concepts/persistence, harness/conversation-store, examples/conversational-agents/chat-app

## Tries again and time limits

There are several layers, and they can multiply. Know which one you use.

| Layer | What is tried again |
|---|---|
| Web connection | One web call |
| Provider’s library | One web call |
| `RetryOnModelErrors`, `ModelFallback` | One model request |
| Tools: `retries={"tools": 2}` | A tool call, after the model corrects it |
| Answer: `retries={"output": 2}` | The final answer, after the model corrects it |
| Durable engine | A whole step. Temporal does it without an end, unless you set one |

Choose **one** of the layers for the web, and give the others a single try. Other errors in a tool aren’t tried again: they stop the run.

Time limits exist for one try (`timeout`), the whole request (`request_timeout`), the first word (`first_event_timeout`), a tool, a hook, an MCP server and the whole run. A normal `def` tool that runs too long is given up, but its thread goes on.

Docs: core-concepts/retries, core-concepts/timeouts

## Models

The same agent works with every provider. Change the text, not the code.

| Group | Pages |
|---|---|
| The large ones | [OpenAI](models/openai), [Anthropic](models/anthropic), [Google](models/google), [xAI](models/xai), [Meta](models/meta), [Mistral](models/mistral), [Cohere](models/cohere), [DeepSeek](models/deepseek), [Moonshot AI](models/moonshotai), [Z.AI](models/zai) |
| In your cloud | [Amazon Bedrock](models/bedrock), [Azure](models/azure), [Google Cloud](models/google-cloud), [Snowflake](models/snowflake), [Cloudflare](models/cloudflare) |
| Hosts of open models | [Groq](models/groq), [Cerebras](models/cerebras), [Hugging Face](models/huggingface), [OpenRouter](models/openrouter), [Crusoe](models/crusoe) |
| On your computer | [Ollama](models/ollama), and [every service that speaks OpenAI’s form](models/compatible-apis) |
| With a subscription | [ChatGPT](models/openai-chatgpt), [Codex](models/openai-codex), [GitHub Copilot](models/github-copilot), [Claude Agent](models/claude-agent) |
| Decision models | [Overview](models/decision), [TypeSafe](models/typesafe), [System One](models/system-one). They answer fixed questions with probabilities |

- **Settings:** temperature, longest answer, thinking, caching, and special ones for each provider. Settings can come from the model, the agent and the run. The last one wins.
- **At most N calls at once:** `ConcurrencyLimitedModel` or `max_concurrency`.
- **Only one call, without an agent:** `model_request` in `pydantic_ai.direct`.
- **Half price, later:** `BatchModelRequests` sends requests to the provider’s batch service.
- **Gateway:** one key for all providers, with limits on cost, from Logfire.

Docs: models/overview, core-concepts/direct, core-concepts/batch, overview/gateway

## The harness

A model alone only writes text. A **harness** is what makes it able to work: files, commands, helpers, a plan, memory, limits and checks. The harness package has all these as capabilities, so you build your own by making a list. [Build your own harness](#harness-build) does it step by step.

```py
from pydantic_ai_harness import Planning, SubAgent, SubAgents

judge = Agent("test", name="photo_judge", description="Judges photos of damaged books")
clerk = Agent("test", capabilities=[Planning(), SubAgents([SubAgent(judge)])])
```

It is before version 1, so names may change between releases. Three harnesses are ready made: [`Coder`](harness/coder) for code, [`Researcher`](harness/researcher) for the web, and [`Freehand`](harness/freehand), a very small one with a single command line tool.

Docs: harness, harness/glossary, harness/examples, harness/integrations

### Where it works: workspaces and sandboxes

A **workspace** is the place for files and commands. The tools stay the same, and one line changes the place.

| Place | Choices |
|---|---|
| This computer, open | `LocalWorkspace` |
| This computer, closed off | [Docker or Podman](harness/docker-container), [BoxLite](harness/boxlite-sandbox), [Smol](harness/smol-sandbox) |
| In the cloud | [Modal](harness/modal-sandbox), [E2B](harness/e2b-sandbox), [Daytona](harness/daytona-sandbox), [Render](harness/render-sandboxes), [boxd](harness/boxd-sandbox), [Agent37](harness/agent37-sandbox), [Sprites](harness/sprites-sandbox), [Bedrock AgentCore](harness/bedrock-agentcore-sandbox) |
| Your own servers | [Kubernetes](harness/kubernetes-sandbox), [OpenSandbox](harness/opensandbox-sandbox), [SSH](harness/ssh-workspace) |
| A thin wrapper | [bubblewrap](harness/bubblewrap-sandbox). Best effort, **not** a protection against bad code |

Docs: core-concepts/workspace, core-concepts/workspace-custom

### Files, commands and screens

| Ability | What it gives |
|---|---|
| [`FileSystem`](harness/filesystem) | Read, write, change, list and search files in one folder. It can’t get out of the folder |
| [`Shell`](harness/shell) | Commands, with lists of what is allowed, and programs that run in the background |
| [`SmartSearch`](harness/smart-search) | Find code by what it does, in plain English |
| [`CodeMode`](harness/code-mode) | The model writes one Python program that calls many tools, in a closed box. Fewer turns, less text. Harmless calls can even start while the program is still being written (`speculate`) |
| [`IPythonCodeMode`](harness/ipython-code-mode) | The same in a lasting notebook. **Not** a closed box |
| [`ToolBridge`](harness/tool-bridge) | A fixed list of tools in front of many changing ones, so caching works |
| [`PlaywrightBrowser`](harness/playwright), [`CDPBrowser`](harness/cdp-browser) | A browser that the agent steers |
| [`BrowserUse`](harness/browser-use) | Hand a whole web job to a browser agent |
| [`ComputerUse`](harness/computer-use) | Mouse, keyboard and screen of a desktop |
| [`LocalStack`](harness/localstack) | A pretend AWS for trying things |

### Thinking and working together

| Ability | What it gives |
|---|---|
| [`Planning`](harness/planning) | A task list that the agent keeps |
| [`PlanMode`](harness/plan-mode) | First only look and plan. Work begins after a person says yes |
| [`Goal`](harness/goal) | Don’t stop until your check accepts the result |
| [`SubAgents`](harness/subagents) | Named helpers, each with a clean conversation |
| [`DynamicWorkflow`](harness/dynamic-workflow) | A program that starts helpers in parallel or in a chain |
| [`Peers`](harness/peers) | Messages between separate agents |
| [`BackgroundTools`](harness/background-tools) | Slow tools run while the agent goes on |
| [`Advisor`](harness/advisor) | Ask a stronger model before deciding |
| [`AdaptiveReasoning`](harness/adaptive-reasoning) | Think more on hard steps, less on easy ones |
| [`ModelRouter`](harness/model-router) | A model picks the model for the run |
| [`Timers`](harness/timers) | “Look again in 5 minutes” |

### Keeping the conversation short

| Ability | What it gives |
|---|---|
| [Compaction](harness/compaction) | Many ways to shorten. Some need no model: cut huge messages, keep only the newest, clear old tool results, drop files read twice. Others write a summary. `TieredCompaction` goes from cheap to thorough and is the good default |
| [`ToolOutputLimits`](harness/tool-output-limits) | Cut or store large results |
| [`WarnOnCacheBusts`](harness/warn-on-cache-busts) | Warn when caching stops working and the price jumps |
| [Media stores](harness/media), [`ConvertFiles`](harness/convert-files) | Keep large files outside the messages, and change picture formats |
| [`LabelCrossModelHistory`](harness/label-cross-model-history) | Tell the model which words came from another model |

### Knowing and remembering

| Ability | What it gives |
|---|---|
| [`Memory`](harness/memory) | A notebook that stays between runs |
| [`Skills`](harness/skills) | Folders of instructions, loaded when needed |
| [`RepoContext`](harness/repo-context) | Reads `AGENTS.md` and similar files of a project |
| [`ConversationSearch`](harness/conversation-search) | Search old conversations |
| [`WorkLog`](harness/work-log) | A log of every tool call, readable after shortening |
| [`Pixeltable`](harness/pixeltable) | Ask questions to tables with pictures and text |
| [`PydanticAIDocs`](harness/pydantic-ai-docs) | The docs of Pydantic AI as a tool |
| [`AnnounceCurrentTime`](harness/announce-current-time), [`AnnounceWorkingDirectory`](harness/announce-working-directory) | The date, and the folder |

### Safety and people

| Ability | What it gives |
|---|---|
| [Guardrails](harness/guardrails) | Your own check on input, each tool call and output. It can allow, change, block, or ask the model to try again |
| [`Permissions`](harness/permissions) | Rules for tools and commands: allow, ask, or deny |
| [`ApprovalReviewer`](harness/approval-reviewer) | A second model agrees to harmless calls, a person sees the rest |
| [`ToolCallJudge`](harness/tool-call-judge) | A second model may stop a call |
| [`AskUser`](harness/ask-user), [`DenyUnanswered`](harness/deny-unanswered) | Questions with choices, and a no if nobody is there |
| [`PromptInjectionDefender`](harness/prompt-injection-defender) | Looks for hidden orders in tool results |
| [`ArtifactScanner`](harness/artifact-scanning) | Checks what the agent writes for later, such as memory |

### Staying on the path

| Ability | What it gives |
|---|---|
| [Spend limits](harness/spend) | Count the cost for a run, a day or a customer, and stop |
| [`ToolBudgets`](harness/tool-budgets) | At most N calls of a tool, no exact repeats |
| [`DetectLoops`](harness/detect-loops) | Notice when it goes round in circles |
| [`ReportRemainingBudget`](harness/report-remaining-budget), [`WrapUpAtLimits`](harness/wrap-up-at-limits) | Tell the agent what is left, and let it finish with an answer |
| [`RequireVerification`](harness/require-verification), [`RefineOutput`](harness/refine-output) | Check the work, or go over the answer once more |
| [`TrajectoryJudge`](harness/trajectory-judge), [`SystemReminders`](harness/system-reminders) | A second model watches, and rules are repeated |
| [`RepairToolArguments`](harness/repair-tool-arguments), [`ReportToolErrors`](harness/report-tool-errors), [`ReportStaleFiles`](harness/report-stale-files) | Mend broken JSON, show errors to the model, warn about changed files |

### Outside services

| Kind | Abilities |
|---|---|
| Searching the web | [Exa](harness/exa-search), [Firecrawl](harness/firecrawl-search), [Keenable](harness/keenable-search), [You.com](harness/youdotcom) |
| Work | [GitHub](harness/github), [Linear](harness/linear), [Notion](harness/notion), [Slack](harness/slack), [Google Workspace](harness/google-workspace), [StackOne](harness/stackone) |
| Customers and meetings | [Pylon](harness/pylon), [Day AI](harness/day-ai), [Grain](harness/grain), [Ordinal](harness/ordinal) |
| Numbers and code | [PostHog](harness/posthog), [Logfire](harness/logfire-mcp), [Macroscope](harness/macroscope) |

Many of these can also change things. Look for `read_only=True`.

### Other doors, and agents that build themselves

- [**ACP**](harness/acp) puts your agent into editors such as Zed (experimental). [**GitHub Agentic Workflows**](harness/gh-aw) runs it on issues and pull requests.
- [`ManagedPrompt`](harness/managed-prompt) takes the instructions from Logfire, so you can change them without a new release.
- [`CapabilityCreation`](harness/capability-creation) lets an agent write a new ability, check it and use it in the next run. Use it only in a sandbox.

## Going on after a crash

There are two levels.

### Level 1: save the steps

[`StepPersistence`](harness/step-persistence) writes each step to a database. After a crash, a new program goes on from the last saved step with `continue_run`, or tries another way with `fork_run`. You need no server. But **you** must start the program again, and the step that was running is done a second time.

### Level 2: a durable engine

An engine also restarts the work by itself, on another computer if needed. Add one capability, and model requests and tool calls become saved steps.

| Engine | Good to know |
|---|---|
| [Temporal](harness/temporal) | The most complete. Its own server or Cloud |
| [DBOS](harness/dbos) | A library, only needs a database |
| [Prefect](harness/prefect) | If you already use it for data |
| [Restate](capabilities/durable_execution/restate), [Hatchet](capabilities/durable_execution/hatchet) | Small servers for durable work |
| [pgtask](harness/pgtask), [Absurd](harness/absurd) | Only PostgreSQL |
| [AWS Lambda](harness/aws-lambda), [Azure Durable Task](harness/azure-durable-task) | Inside that cloud |
| [Airflow](capabilities/durable_execution/airflow) | Agents as steps of data jobs |
| [Render Workflows](harness/render-workflows) | Runs in the background. A step may be done again |

On most engines, a run can also **wait inside** for an approval or an answer. Render Workflows can’t: end the run there, and start again with the answer. A very long run on Temporal can start a fresh history on its way (`continue_as_new`).

Use one engine for each agent. Tools need fixed names, and what goes in and out must be savable. The docs have a table of which ability works with which engine. The lesson [Pydantic AI + Temporal](#pydantic-temporal) shows it at work.

Docs: capabilities/durable_execution/overview, capabilities/durable_execution/backends, capabilities/durable_execution/compatibility, harness/step-persistence

## Several agents

The docs describe five steps, from simple to complex. Take the first that is enough.

1. **One agent** with good tools.
2. **Delegation:** a tool of one agent calls another and gets its answer. Pass `usage=ctx.usage` so both count together. `SubAgents` does it for you.
3. **Handing over in code:** your program calls one agent, looks at the result, calls the next.
4. **A graph:** for processes with many branches.
5. **Deep agents:** planning, files, helpers, sandboxes and memory together. That is the harness.

Docs: guides/multi-agent-applications, examples/complex-workflows/medical-agent-delegation, examples/complex-workflows/flight-booking, examples/slack-lead-qualifier

## Graphs

Pydantic Graph is a library of its own, for steps and arrows. The docs warn: don’t use a nail gun if a hammer is enough.

```py
from pydantic_graph import GraphBuilder, StepContext, reduce_list_append

g = GraphBuilder(input_type=list[int], output_type=list[int])

@g.step
async def with_tax(ctx: StepContext[None, None, int]) -> int:
    return round(ctx.inputs * 1.2)

collect = g.join(reduce_list_append, initial_factory=list[int])
g.add(
    g.edge_from(g.start_node).map().to(with_tax),
    g.edge_from(with_tax).to(collect),
    g.edge_from(collect).to(g.end_node),
)
prices = g.build()
```

- **Steps** are functions. **Edges** say what comes next, checked by types.
- **Decisions** choose a path by type or value.
- **Parallel:** send one value to several steps (`broadcast`) or each item of a list to its own copy (`map`).
- **Joins** collect results with a reducer. Some can stop early.
- **Drawing:** a graph can be shown as Mermaid.
- The older way, with classes and `BaseNode`, still works.
- A graph has **no saved state of its own** in version 2. For runs that must survive a crash, use a durable engine. If you want a saved graph with pauses and time travel, that is a good reason for LangGraph.

Docs: graph/graph, graph/builder, graph/builder/steps, graph/builder/decisions, graph/builder/parallel, graph/builder/joins

## Web pages and terminals

| Way | What it gives |
|---|---|
| `agent.to_web()` | A finished chat page for trying your agent |
| [AG-UI](integrations/ui/ag-ui) | A common protocol for web pages, with shared state and approvals |
| [Vercel AI](integrations/ui/vercel-ai) | For pages made with Vercel’s AI SDK |
| [Pax](pax) | A coding agent in the terminal. Any agent of yours can use it as its window |
| `clai` | The older small chat in the terminal. Replaced by Pax, and removed in version 3 |
| A2A | Agents that talk to agents of others, through the package `fasta2a` |

With all web ways, messages come from the browser. Don’t trust them: load the real conversation from your own store.

Docs: overview/interfaces, guides/web, integrations/ui/overview, integrations/cli, examples/ag-ui, examples/streaming/cancellation

## Voice

`agent.realtime()` opens a live conversation. The model hears and speaks, and the agent’s tools, instructions and limits work as before.

| Topic | In short |
|---|---|
| Providers | [OpenAI](realtime/openai), [Azure](realtime/azure), [Gemini Live](realtime/gemini), [xAI](realtime/xai), [ElevenLabs](realtime/elevenlabs), [Fish Audio](realtime/fishaudio) |
| Whose turn? | The provider hears when somebody stops speaking. You can adjust it |
| Interrupting | What the person didn’t hear is cut from the conversation |
| Who speaks first? | Send a text turn, and the agent greets the caller |
| Push-to-talk | Turn the detection off, and say yourself when the person has finished |
| Slow tools | The model can go on talking while a tool works |
| Connecting | From the browser straight to the provider with WebRTC, through your server, or by phone with Twilio |
| After a break | With a `reconnect` rule, the session calls again and goes on. Providers also end long calls, so you need it. It doesn’t work for the agents of ElevenLabs and Fish Audio. The conversation can continue as text |

Docs: realtime/overview, realtime/audio, realtime/turns, realtime/events, realtime/tools, realtime/history, realtime/lifecycle, realtime/capabilities, realtime/deployment, realtime/observability, realtime/troubleshooting, examples/realtime/realtime-voice, examples/realtime/realtime-camera, examples/realtime/realtime-handoff, examples/realtime/realtime-text-to-audio, examples/realtime/realtime-twilio, examples/realtime/realtime-webrtc

## Documents, pictures and speech

- **Search in your documents:** `Embedder` turns text into numbers with one form for many providers. Store them in a database of your choice, and give the agent a search tool. There is no collection of loaders and stores as in LangChain.
- **A second look (reranking):** search quickly for 50 pieces, then let a more careful model pick the best 5. You bring that model yourself.
- **Pictures:** `ImageGenerator` makes or edits one without an agent. Inside an agent, use an image as `output_type`, or the `ImageGeneration` ability.
- **Speech to text:** a transcription call, also without an agent, with one form for several providers.

Docs: guides/embeddings, guides/image-generation, guides/transcription, examples/data-analytics/rag, examples/data-analytics/data-analyst, examples/data-analytics/twelvelabs-video-agent

## Testing

- `TestModel` calls every tool once and gives a fitting answer, without a real model.
- `FunctionModel` lets you write what the model “says”.
- `agent.override(model=…, deps=…)` puts them in place.
- `ALLOW_MODEL_REQUESTS = False` makes sure that no test costs money.
- `capture_run_messages()` shows what was said.

Docs: guides/testing

## Measuring: Pydantic Evals

A test says yes or no. An eval says **how good**. You make a `Dataset` of `Case`s and run your function on each.

| Judge | Examples |
|---|---|
| Fixed rules | Equal, contains, right type, fast enough |
| Another model | `LLMJudge` with your rule, `GEval` with steps and points |
| The path | Right tools, right order, right arguments, not too many calls |
| Inside the run | `HasMatchingSpan` looks into the trace |
| The whole set | Confusion matrix, precision and recall |
| Your own | A small class |

Also there: datasets as YAML files or made by a model, several runs of each case, a limit on how many at once, tries again, setup and clean-up for each case, use inside pytest, and other libraries as judges. **Online evaluation** scores a part of the real traffic in the background.

Docs: evals/evals, evals/getting-started/quick-start, evals/getting-started/core-concepts, evals/examples/simple-validation, evals/evaluators/overview, evals/evaluators/built-in, evals/evaluators/llm-judge, evals/evaluators/standard-quality-metrics, evals/evaluators/agentic, evals/evaluators/span-based, evals/evaluators/report-evaluators, evals/evaluators/custom, evals/evaluators/framework-integrations, evals/how-to/dataset-management, evals/how-to/dataset-serialization, evals/how-to/concurrency, evals/how-to/multi-run, evals/how-to/retry-strategies, evals/how-to/lifecycle, evals/how-to/metrics-attributes, evals/how-to/logfire-integration, evals/how-to/pytest, evals/online-evaluation

## Seeing what happens

Pydantic AI sends traces in the open format **OpenTelemetry**. Two lines send them to Logfire: `logfire.configure()` and `logfire.instrument_pydantic_ai()`. Any other program that reads the format works too. You can leave out the texts if they are private. A trace shows each request, tool, helper, token count and price.

Docs: integrations/logfire, capabilities/instrumentation

## Real use

The docs’ page for production asks: What happens after a crash? Who pays if it runs wild? How do you test it, and how do you see it?

- **What goes out:** only what you set up. While you develop, it looks for a newer version, and you can turn that off. It sends no usage data.
- **On your own machines:** yes, also with local models and without the internet.
- **Safety:** run code from a model only in a sandbox, ask a person before anything that can’t be undone, and set limits on cost.

Docs: production, production/network-requests, production/enterprise, overview/enterprise-support, overview/troubleshooting

## Build a coding agent

One guide starts from the ready-made `Coder` in a few lines. Then it takes it apart, changes the pieces, adds planning, skills and approvals, and moves it into a sandbox. At the end, the same agent runs in the terminal, in an editor, on a web page and in automatic checks. It is a good way to understand what a harness does. There are also skills that teach your own coding agent to write Pydantic AI code.

Docs: guides/build-your-own-coding-agent, overview/coding-agent-skills

## Compared with others

The docs compare Pydantic AI with fourteen others. They are written by its makers, so read them as one side of the story. One example: the page about LangChain and LangGraph still says that Pydantic Graph can save its state, but the version checked for this course can’t.

Docs: comparisons/vs-langchain-langgraph, comparisons/vs-claude-agent-sdk, comparisons/vs-openai-agents-sdk, comparisons/vs-google-adk, comparisons/vs-crewai, comparisons/vs-agno, comparisons/vs-mastra, comparisons/vs-strands, comparisons/vs-microsoft-agent-framework, comparisons/vs-vercel-ai-sdk, comparisons/vs-openhands, comparisons/vs-pi, comparisons/vs-livekit, comparisons/vs-pipecat, comparisons/migrate-from-other-frameworks

## Versions

Version 2.0 came out on 23 June 2026. Within version 2, code that works should go on working. Things marked beta, and the harness while it is at 0.x, may change. To come from version 1, first go to its last release, mend all warnings, then move up.

Docs: overview/migration, project/version-policy, project/changelog, project/contributing

## Every official page

These are all the pages in Pydantic AI’s official docs on 23 December 2026. The parts above explain the features. The pages named “API reference” list every class and function, so they are only in this list.

@index
