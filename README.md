# Agent Orchestration Lab

A progressive, hands-on curriculum that implements one **Vendor Due Diligence & Risk Approval Pipeline** four ways. The local exercises are offline-first and use stable mock company data; learners can focus on types, state, routing, retries, and recovery instead of API credentials.

## Start everything

```bash
./start
```

The launcher creates `.venv` if needed, installs or updates the dependencies, starts the local Temporal stack, waits for its service port, then launches both Temporal workers and the Streamlit learning UI. Open <http://localhost:8501> for the course and <http://localhost:8080> for Temporal's workflow UI. Press Ctrl-C to stop the UI and workers; Temporal stays up so its history is retained. Run `docker compose down` when you also want to stop Temporal and PostgreSQL.

Temporal workflow definitions live under `orchestration/`, where their module paths are valid Python identifiers. The numbered `03_.../workflow.py` and `04_.../workflow.py` files re-export those definitions for the curriculum. Temporal's sandbox imports workflow classes by module name; a path like `04_temporal_langgraph_pydantic_ai.workflow` cannot appear in a generated Python `from` statement.

The sidebar teaches the shared workflow, each architecture, a comparison table, and guided break-it labs. Try Northstar (risk 18), Amber (risk 54), and Redwood (risk 88). The thresholds are: `<30` auto-approve, `30–75` human review, `>75` reject.

For the full narrative walkthrough, including framework foundations, Mermaid diagrams, the expanded identity-platform procurement case, and a failure matrix, read [The Vendor Approval Story](docs/architecture-story.md) or open **Architecture story** in the UI.

## The business workflow, in plain terms

The system receives a vendor name and requested amount. A research step gathers a company description, financial health, and compliance flags. The result must be a `VendorRiskReport`, so later steps can rely on `risk_score` being an integer and `flags` being a list of strings. The router applies fixed business rules:

1. **Score below 30:** produce an onboarding summary automatically.
2. **Score from 30 through 75:** stop and ask a person to approve or decline.
3. **Score above 75:** reject and draft a rejection notice automatically.

The mock data makes this repeatable: Northstar is low risk (18), Amber needs review (54), and Redwood is high risk (88). There is no live vendor API or model key required for the lesson.

## What each framework brings

### Pydantic AI: the typed agent boundary

Pydantic AI organizes one agent run. An `Agent` declares the model, instructions, dependencies, tools, and expected output. `deps_type` and `RunContext` make the services available to a tool explicit. `@agent.tool` exposes a typed Python function to the model. `output_type=VendorRiskReport` makes structured output validation part of the agent boundary.

Pydantic AI answers: **How does this agent use tools and return data that my application can trust?** It does not, by itself, persist this procurement case, manage a multi-day review, or recover process state after a host restart. In Stage 1, ordinary Python `async` code owns retry and routing.

Official references: [Pydantic AI overview](https://pydantic.dev/docs/ai/overview/), [Agents](https://pydantic.dev/docs/ai/core-concepts/agent/), [Tools](https://pydantic.dev/docs/ai/tools-toolsets/tools/), and [structured output](https://pydantic.dev/docs/ai/core-concepts/output/).

### LangChain: an agent harness option

LangChain's Python `create_agent` composes a model, tools, prompt, and optional middleware into an agent loop. It is another way to build the research agent, alongside Pydantic AI. The Agent Harness Lab runs the same mock evidence lookup in both frameworks without API credentials. The scripted LangChain model makes a tool call and then returns a final message; the application then validates the shared domain report. LangChain also supports configured structured output via `response_format`.

LangChain answers: **How can I assemble and customize an agent harness with the tools and middleware I need?** It does not automatically provide the durable, multi-day business case in this example.

Official references: [LangChain overview](https://docs.langchain.com/oss/python/langchain/overview), [agents](https://docs.langchain.com/oss/python/langchain/agents), [tools](https://docs.langchain.com/oss/python/langchain/tools), and [middleware](https://docs.langchain.com/oss/python/langchain/middleware/overview).

### LangGraph: explicit steps and inspectable state

LangGraph describes a process as **nodes** connected by **edges**. Nodes read and update a shared state object. Conditional edges select a route from that state. A checkpointer stores state snapshots under a `thread_id`; `interrupt()` pauses at a human decision and `Command(resume=...)` continues that same thread.

LangGraph answers: **What step is next, what data does the process currently hold, and where can it pause?** It is useful when the graph itself is important to inspect and change. A checkpointer stores the graph state, but it does not make every outside side effect safe: a failed node may run again, so writes and calls need idempotency or their own recovery design.

LangChain and LangGraph are related but distinct. Current LangChain `create_agent` is built on LangGraph, and its result is a compiled graph. Use `create_agent` when the standard model/tool loop and middleware are what you need. Use direct `StateGraph` when you need to design a larger topology of deterministic nodes, agent nodes, branches, joins, and human pauses. A LangChain agent can be included as a node/subgraph inside a custom LangGraph. The four core patterns here use Pydantic AI as the research agent so that agent framework stays constant across architectures.

Official references: [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview), [persistence](https://docs.langchain.com/oss/python/langgraph/persistence), and [interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts).

### Temporal: durable execution over time and failures

Temporal runs workflow code through Workers and stores an Event History in the Temporal Service. A Workflow coordinates the case and must be deterministic so Temporal can replay it. Activities perform outside-world work such as network calls and model/tool operations. Temporal schedules these on a Worker, records their results, and retries failures under a retry policy. Signals deliver events such as a reviewer decision; workflow timers can wait days without holding a Worker thread.

Temporal answers: **How does this process continue after a Worker or machine disappears, and how can it wait for people or time?** A completed Activity result can be replayed from history. An Activity that fails before completion can run again from its start, so Activities should be small enough to retry and side effects should be idempotent.

Pydantic AI's [current Temporal integration](https://pydantic.dev/docs/ai/harness/temporal/) adds `TemporalDurability` to the agent. The agent still runs as `await agent.run(...)`, while model requests and tool calls cross into Temporal Activity execution. `PydanticAIWorkflow` identifies the agent used by the Workflow, and `PydanticAIPlugin` registers the agent's durable work with the Worker.

Official references: [Temporal Python SDK](https://docs.temporal.io/develop/python), [message passing](https://docs.temporal.io/develop/python/workflows/message-passing), and [retry policies](https://docs.temporal.io/encyclopedia/retry-policies).

## When the frameworks work together

The frameworks fit together as nested responsibilities rather than competing routers:

```text
Temporal Workflow (the durable case over hours or days)
  └── Activity (a retriable unit of work)
       └── LangGraph (the inner decision graph and its checkpointed state)
            └── Pydantic AI Agent (typed research using tools)
```

For Stage 4, the outer Temporal Workflow owns the durable case ID and human Signal. It schedules a graph Activity. The Activity starts or resumes LangGraph using a stable graph `thread_id`. LangGraph runs its research node, which calls Pydantic AI and stores the typed report in graph state. If LangGraph reaches `interrupt()`, the Activity returns a pause payload. Temporal waits for the reviewer Signal, then schedules the graph Activity again with the same thread ID and decision. LangGraph resumes its checkpoint and finishes the review route.

The boundaries matter:

- Temporal Workflow code owns Signals, timers, and Activity scheduling. It must not make unrecorded external calls.
- Activity code owns LangGraph invocation and checkpointer access. The graph Activity may be retried, so use the same graph thread and make repeated side effects safe.
- LangGraph owns the internal node/edge/state model. It does not call Temporal Workflow primitives.
- Pydantic AI owns model/tool orchestration and typed report extraction. It does not own the lifetime of the procurement case.

This stack is useful when a business process needs Temporal's durable lifetime and queues **and** the inner decision graph needs LangGraph's explicit state and graph-level inspection. If the inner route is just a few stable branches, using both Temporal and LangGraph often adds more state stores and operational work than value; Temporal plus Pydantic AI can be enough.

LangChain can take the inner agent role instead of Pydantic AI. A custom LangGraph may host a LangChain `create_agent` graph as a node/subgraph, while Temporal wraps the whole graph in a durable Activity. Alternatively, Temporal can directly coordinate a LangChain agent through Activity work. There is no automatic `TemporalDurability` bridge for LangChain like the Pydantic AI integration shown here, so keep LangChain's model/tool I/O in Temporal Activities. Pydantic AI and LangChain are usually alternative harnesses for a given agent; combining both around one research loop would add overlapping responsibilities.

## Repository map

```text
.
├── app.py                              # Guided Streamlit course UI
├── shared/
│   ├── models.py                       # VendorRiskReport and routing rules
│   └── tools.py                        # Offline mock registry and typed agent tool
├── orchestration/
│   ├── temporal_agent_workflow.py      # Sandbox-importable Stage 3 definition
│   └── temporal_graph_workflow.py      # Sandbox-importable Stage 4 definition
├── docs/architecture-story.md          # Full architecture story and diagrams
├── 01_pydantic_ai_only/workflow.py     # Typed agent and in-memory control flow
├── 02_langgraph_plus_pydantic_ai/      # StateGraph, SQLite checkpoint, interrupt
├── 03_temporal_plus_pydantic_ai/       # Pydantic AI native Temporal durability
├── 04_temporal_langgraph_pydantic_ai/  # Temporal Activity wrapping a graph
├── docker-compose.yml                  # Local Temporal + PostgreSQL + UI
└── pyproject.toml
```

## Architecture comparison

| Stage | Main responsibility | State storage | HITL | What may repeat after failure | Key rule | Complexity |
|---|---|---|---|---|---|---|
| 01 · Pydantic AI | Agent tools and typed extraction; Python owns routing | Process memory | Caller prompt/result | The application reruns from the beginning | Ordinary Python control flow | Low |
| 02 · LangGraph + Pydantic AI | Explicit nodes, edges, and process state | SQLite checkpoint by `thread_id` | `interrupt()` then `Command(resume=...)` | An incomplete node | Make node side effects safe to repeat | Medium |
| 03 · Temporal + Pydantic AI | Durable case lifecycle, retries, Signals, timers | Temporal Event History | Signal plus `wait_condition` | An incomplete/retried Activity | Workflow deterministic; I/O through Activities | Medium-high |
| 04 · All three | Temporal outside, graph inside Activity, agent inside graph node | Temporal history and graph checkpoints | Temporal Signal resumes graph thread | Activity may retry; graph resumes completed checkpoints | No Temporal Workflow primitives inside graph Activity | High |

An Activity is not a transaction. If it crashes before completion, Temporal can run it again. Split expensive work into separate Activities, use idempotency keys, or persist progress when repeating the whole Activity would be costly.

## Run the modules

```bash
python -m 01_pydantic_ai_only.workflow
python -m 02_langgraph_plus_pydantic_ai.workflow
```

Stage 2's first invocation pauses at review. In a second Python process, resume it with the same thread ID:

```bash
python -c 'from importlib import import_module; print(import_module("02_langgraph_plus_pydantic_ai.workflow").run("Amber Works", 125000, "lab-amber", approve=True))'
```

With `./start` running, start a Stage 3 review case:

```bash
python -m 03_temporal_plus_pydantic_ai.start
python -m 03_temporal_plus_pydantic_ai.approve WORKFLOW_ID yes
```

Stage 4's worker is also started by `./start`; start its case and then signal the review:

```bash
python -m 04_temporal_langgraph_pydantic_ai.start
python -m 04_temporal_langgraph_pydantic_ai.approve WORKFLOW_ID yes
```

The graph boundary is deliberately visible in `04_temporal_langgraph_pydantic_ai/workflow.py`.

## Teaching notes and break-it labs

1. **01 — Lose memory.** Run the Amber request and stop at the review pause. Kill Python and restart. The report and review context are local values and cannot be resumed. Enable the one-time timeout and follow the explicit retry. The awkwardness is application-owned recovery and manually carrying state.
2. **02 — Resume a graph.** Run the module, observe the `interrupt` payload, kill Python, then resume `lab-amber` in a new process. Research should not be repeated because its node result is checkpointed. Inject an exception in the research node to see that an incomplete node is rerun.
3. **03 — Restart a worker.** Start a workflow, stop the worker after it schedules research, and restart the worker against the same Temporal service. Send an approval Signal while the workflow waits. Add a `workflow.sleep(timedelta(days=3))` before the wait condition to observe that timers do not reserve a worker thread. Activity retry policy controls transient failures; workflow replay restores decisions from history.
4. **04 — Crash inside the graph Activity.** Stop the worker while its graph Activity runs. Temporal retries it; LangGraph can restore completed nodes from its SQLite checkpoint using the stable thread ID. Verify that no graph node calls a Temporal Signal, timer, or workflow API. If durable audit state is needed across machines, move LangGraph's checkpointer from local SQLite to a shared backend.

Ask learners to record what state survived, which step reran, whether repeating it was safe, and which ID located the persisted state.

## Boundary and version note

The current Pydantic AI Temporal integration attaches `TemporalDurability` to an `Agent` and uses `PydanticAIWorkflow` and `PydanticAIPlugin`. Stage 3 follows that documented API. The `TemporalAgent` wrapper is deprecated. Temporal workflow code must remain deterministic; database/API/model work belongs in Activities. The Stage 4 graph Activity owns its own checkpointer and contains no nested Temporal workflow primitives.
