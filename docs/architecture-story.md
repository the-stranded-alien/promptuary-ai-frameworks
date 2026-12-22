# The Vendor Approval Story: From Agent to Durable System

This guide follows one procurement case through the Pydantic AI, LangChain/LangGraph, and Temporal ecosystems and four architectures. It starts by introducing each toolkit on its own terms, then shows what changes when frameworks are combined, and finally follows a large, realistic vendor request through every pattern.

## Cast of the story

Imagine a company is buying a new cloud platform that will manage employee identity and access. The contract is worth **$2.4 million over three years**. It will connect to HR and finance systems, process employee names and work emails, and become part of the login path for several thousand employees. Procurement wants the vendor approved before a planned company rollout in six weeks.

This is no longer a one-question lookup. Several teams have work to do:

- **Procurement** checks the supplier, request amount, business owner, contract length, and renewal terms.
- **Finance** checks liquidity, debt, revenue stability, and whether the supplier can support a multiyear contract.
- **Compliance** checks sanctions, ownership, tax status, and required certifications.
- **Security and privacy** check access controls, incident history, subprocessors, data location, and a data-processing agreement.
- **Legal** reviews liability, breach notification, audit rights, termination, and indemnity terms.
- **A human approver** decides whether unresolved risk can be accepted and with what controls.
- **Onboarding** creates the vendor record, assigns an owner, and tracks conditions after approval.

Some checks are independent and can run in parallel. Some depend on earlier results. Evidence may arrive late. A person may take several days to respond. A worker can crash during a registry call. The business still needs one coherent case, one final decision, and a record of why it was made.

The repository uses compact, deterministic fixtures so the labs run offline. Its `VendorRiskReport` compresses research into company summary, financial health, a risk score, and flags. The larger story explains how the same architecture boundaries scale to security findings, contract clauses, evidence completeness, controls, and multiple human approvers.

## First, meet the frameworks

### Pydantic AI is the specialist researcher

Pydantic AI handles an **agent run**: give a model instructions, tools, dependencies, and an output contract. The agent can call a typed Python function such as `lookup_vendor`, then return a report that Pydantic validates.

In our story, the research agent is like a careful analyst who knows how to request evidence and fill in a standard form. `deps_type` describes the services available to the analyst. `RunContext` supplies those dependencies to a tool. `@agent.tool` declares a tool's arguments and return type. `output_type=VendorRiskReport` validates the handoff to the rest of the system.

Pydantic AI owns the **inside of the agent run**. It does not automatically own the full procurement case, save every stage of a process, or wait durably for a person for six days. Those are process-lifecycle concerns.

Official reading: [Pydantic AI overview](https://pydantic.dev/docs/ai/overview/), [Agents](https://pydantic.dev/docs/ai/core-concepts/agent/), and [structured output](https://pydantic.dev/docs/ai/core-concepts/output/).

### LangChain is another agent harness

LangChain's Python `create_agent` is a higher-level way to build a model/tool loop. You pass a model, tools, a system prompt, and optionally middleware and a response schema. The agent calls the model, executes requested tools, then calls the model again until it finishes. LangChain is useful when its harness and middleware are the right fit for the agent.

```python
from langchain.agents import create_agent

researcher = create_agent(
    model=my_chat_model,
    tools=[lookup_vendor_evidence],
    system_prompt="Gather the evidence needed for vendor due diligence.",
    response_format=VendorRiskReport,
)
result = researcher.invoke({"messages": [{"role": "user", "content": request_text}]})
report = result["structured_response"]
```

For this curriculum, LangChain is compared with Pydantic AI as an **agent harness choice**. They are not nested as two competing loops around the same research. The demo includes a no-key scripted LangChain tool loop; a provider-backed LangChain model can replace the scripted model without changing the tool shape.

```mermaid
flowchart LR
  Input[Research request] --> Agent[Pydantic AI Agent]
  Agent -->|typed args| Tool[Typed Python tool]
  Tool --> Evidence[Mock registry / finance / compliance]
  Evidence --> ToolResult[Tool result]
  ToolResult --> Agent
  Agent -->|validated schema| Report[VendorRiskReport]
```

### LangGraph is the case map and state notebook

LangGraph models a process as a **graph**. A node performs a step; an edge says what may happen next. Nodes read and update a shared state object. Conditional edges make routing explicit. A checkpointer saves snapshots of state for a `thread_id`.

In our story, nodes could be `intake`, `research_finance`, `research_security`, `review_evidence`, `route`, `human_approval`, `create_vendor`, and `notify_owner`. Parallel branches can gather independent evidence. A join node can wait until the required reports exist. A conditional edge can route a low-risk case to onboarding and a high-risk case to rejection. `interrupt()` can pause at a human decision; `Command(resume=...)` can continue that thread later.

LangGraph owns the **shape and state of the inner process**. Its checkpoint lets the graph recover node state, but it does not turn each outside side effect into a durable transaction. A node that fails before its output is checkpointed may run again.

Official reading: [LangGraph persistence](https://docs.langchain.com/oss/python/langgraph/persistence) and [interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts).

### LangGraph and LangChain are related, not interchangeable names

LangGraph supplies explicit graph primitives: state, nodes, edges, conditional routing, checkpointing, interrupts, and streaming. Current LangChain `create_agent` is built on LangGraph, so a simple LangChain agent already runs on graph machinery for its model/tool loop. You reach for direct LangGraph when you want to design the broader process topology yourself, such as combining specialist nodes, deterministic checks, joins, and human pauses.

| Name | Think of it as | Typical entry point |
|---|---|---|
| LangChain | Higher-level agent harness and integrations | `create_agent(...)` |
| LangGraph | Lower-level stateful workflow/agent runtime | `StateGraph(...)` |
| LangChain agent inside custom LangGraph | A ready-made agent loop used as a node/subgraph in a larger process | `graph.add_node("researcher", agent)` or a wrapper node |

LangChain middleware runs inside the compiled graph returned by `create_agent`; it is not a separate runtime. In a custom graph that contains a LangChain agent subgraph, the outer graph owns procurement routing and the inner agent owns its model/tool loop. The four core stages use Pydantic AI instead so the same typed agent can be compared against Temporal's native Pydantic AI durability integration.

Official reading: [LangChain overview](https://docs.langchain.com/oss/python/langchain/overview), [LangChain agents](https://docs.langchain.com/oss/python/langchain/agents), [middleware](https://docs.langchain.com/oss/python/langchain/middleware/overview), and [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview).

```mermaid
flowchart TD
  Intake --> Finance[Finance research]
  Intake --> Security[Security + privacy research]
  Intake --> Compliance[Compliance research]
  Finance --> Join[Evidence review]
  Security --> Join
  Compliance --> Join
  Join --> Route{Risk route}
  Route -->|low| Onboard[Onboarding]
  Route -->|medium| Pause[Human approval interrupt]
  Route -->|high| Reject[Rejection notice]
  Pause -->|approved| Controls[Record approved controls]
  Pause -->|declined| Reject
  Controls --> Onboard
```

### Temporal is the durable clock and case ledger

Temporal is a **durable execution platform**. Your application defines a Workflow, a Worker runs it, and the Temporal Service stores an Event History. The Workflow coordinates the case. Activities perform work that can touch APIs, databases, or models. Temporal records Activity outcomes, retries failed Activities, and replays Workflow code to rebuild state after a Worker restart.

In our story, a Temporal Workflow can keep a case alive while a security report is pending, wait until a reviewer sends an approval Signal, and schedule a follow-up audit six months later. A workflow timer does not occupy a worker thread while it waits. The persisted history lets another Worker continue after a crash.

Temporal owns **the lifetime and durability of the case**. Workflow code must be deterministic: on replay it must make the same choices from the same recorded history. Put outside-world I/O in Activities. An Activity may execute again if it fails before Temporal records completion, so it should be safe to retry.

Official reading: [Temporal Python SDK](https://docs.temporal.io/develop/python), [Python message passing](https://docs.temporal.io/develop/python/workflows/message-passing), and [Temporal retry policies](https://docs.temporal.io/encyclopedia/retry-policies).

```mermaid
sequenceDiagram
  participant App as Procurement app
  participant T as Temporal Service
  participant W as Worker / Workflow
  participant A as Activity
  App->>T: Start case workflow
  T->>W: Deliver workflow task
  W->>T: Schedule research Activity
  T->>A: Deliver activity task
  A-->>T: Return typed report
  T-->>W: Recorded activity result
  W->>T: Wait for approval Signal
  Note over T: Durable wait; no worker thread held
  App->>T: Send approval Signal
  T->>W: Replay and continue workflow
```

## Next, combine frameworks by responsibility

The frameworks fit together when each one owns a different boundary. They should not all try to own routing, persistence, and retries for the same step.

### Pattern A: Pydantic AI alone

```mermaid
flowchart LR
  Caller --> Python[Async Python function]
  Python --> Agent[Pydantic AI research agent]
  Agent --> Tool[Vendor lookup tool]
  Agent --> Report[Validated report]
  Report --> Python
  Python --> Branch{Risk threshold}
  Branch --> Approve[Onboarding summary]
  Branch --> Review[Return pause to caller]
  Branch --> Reject[Rejection notice]
```

**Ownership:** Pydantic AI owns the agent loop and typed extraction. The caller's Python function owns retries, route selection, and human interaction. State lives in Python memory.

**Use it when:** a request is short, a process restart is acceptable, or a durable job system already surrounds the agent.

**What gets awkward:** a process that exits while waiting for a reviewer loses its local report and current position unless you build a database-backed state machine yourself.

### Pattern B: LangGraph + Pydantic AI

```mermaid
flowchart TD
  LG[LangGraph StateGraph + checkpointer] --> R[Research node]
  R --> PA[Pydantic AI Agent]
  PA --> T[Typed research tool]
  T --> PA
  PA --> Report[VendorRiskReport in graph state]
  Report --> Route{Conditional edge}
  Route -->|low| Low[Onboarding node]
  Route -->|medium| Int[interrupt for reviewer]
  Route -->|high| High[Rejection node]
  Int --> Resume[Command resume on same thread]
  Resume --> Done[Finish review branch]
```

**Ownership:** LangGraph owns node order, conditional edges, state and human pause/resume. Pydantic AI owns the research agent within a node. SQLite owns local graph checkpoints.

**What improved:** after `research` completes and its result is checkpointed, restarting the process does not require repeating that node. The same `thread_id` identifies the saved case.

**What remains:** the host must run the graph again after restart, and external side effects in a node need idempotency. SQLite is local storage; it is not a distributed worker service.

### Pattern C: Temporal + Pydantic AI

```mermaid
flowchart TD
  T[Temporal Workflow: durable case] --> Agent[await Pydantic AI agent.run]
  Agent --> Cap[TemporalDurability capability]
  Cap --> ModelAct[Temporal Activity: model request]
  Cap --> ToolAct[Temporal Activity: tool call]
  ModelAct --> Agent
  ToolAct --> Vendor[Vendor evidence service]
  Agent --> Report[Typed report]
  Report --> Route{Workflow risk route}
  Route -->|medium| Wait[Wait for reviewer Signal]
  Wait --> Resume[Workflow continues from Event History]
```

**Ownership:** Temporal owns the durable Workflow, Event History, worker queue, Activity scheduling and retry. Pydantic AI owns agent behavior and output validation. With `TemporalDurability`, Pydantic AI routes model and tool operations through Temporal Activities. `PydanticAIWorkflow` and `PydanticAIPlugin` connect the agent's durable work to the Worker.

**What improved:** completed Activity results are available on replay, and the case can wait for a Signal or timer for a long time. Workflow code is reconstructed from history instead of relying on process memory.

**What remains:** no graph abstraction is introduced. If the decision process becomes a dense set of subflows, parallel branches, and re-usable graph nodes, plain Workflow code may become hard to inspect.

**Temporal + LangChain is also possible:** Temporal can own the durable Workflow while Activities call a LangChain agent. Model and tool I/O must remain behind Activity boundaries; LangChain does not automatically gain Pydantic AI's `TemporalDurability` capability. Use Temporal Workflow APIs for deterministic coordination and keep LangChain agent work in retriable Activities, or split model/tool calls into separate idempotent Activities when finer recovery is important.

### A useful pair outside the four-stage path: Temporal + LangGraph

This pair is valid even without Pydantic AI. Temporal can own a long-lived outer process and call a LangGraph run in an Activity; LangGraph can own the inner graph state and interrupt. Use it for a durable workflow whose internal steps are mostly deterministic or ordinary Python functions. Pydantic AI is only needed if one of those steps benefits from model-directed tool use or typed model extraction. Stage 4 adds Pydantic AI because vendor research is a natural agent task.

**LangGraph + LangChain is another valid pair:** `create_agent` returns a compiled graph, so a custom LangGraph can include the LangChain agent as a subgraph/node. The outer graph coordinates finance, security, approval, and onboarding; the inner LangChain graph runs the model/tool loop. This is not a second independent LangGraph service. It is a higher-level agent graph nested in a custom process graph.

### Pattern D: Temporal + LangGraph + Pydantic AI

```mermaid
flowchart TB
  subgraph Temporal[Temporal durable outer process]
    WF[Workflow: case ID, Signals, timers]
    WF -->|schedule| ACT[Activity: run or resume graph]
    WF -->|wait for person| SIG[Approval Signal]
    SIG --> WF
  end
  subgraph Graph[LangGraph stateful inner process]
    ACT --> N1[Intake / evidence nodes]
    N1 --> N2[Conditional routing]
    N2 --> N3[interrupt / graph checkpoint]
  end
  subgraph Agent[Pydantic AI specialist]
    N1 --> PA[Agent + typed tool calls]
    PA --> VR[VendorRiskReport]
    VR --> N2
  end
  N3 -->|pause payload returned| WF
  WF -->|after Signal: same graph thread| ACT
```

**Temporal owns:** the long-lived case, worker queue, Event History, human Signal, timers, and scheduling/retrying the graph Activity.

**LangGraph owns:** the inner multi-step state machine, node and edge routing, graph checkpoint and graph-level interrupt. The stable graph `thread_id` identifies its saved state.

**Pydantic AI owns:** typed agent execution inside research nodes: dependency injection, tool calls and validated extraction.

**The graph Activity owns the bridge:** it invokes LangGraph and translates the graph's pause or completion into a result that the outer Temporal Workflow can understand. It does not call Temporal Workflow APIs.

In this particular Stage 4 implementation, the whole LangGraph invocation is the Temporal Activity boundary. Its Pydantic AI agent runs inside the Activity; it is not separately attached to `TemporalDurability` or registered through `PydanticAIPlugin`. Stage 3 demonstrates the native Pydantic AI-to-Temporal activity integration. Stage 4 demonstrates the other valid boundary choice: Temporal retries the graph Activity, while LangGraph checkpoints the graph inside it. Avoid wrapping the same inner work in overlapping durability layers without a clear reason, because it becomes harder to reason about which retry boundary restarted which operation.

**Use this only when:** the business process needs Temporal's durable life outside and the inner decision process benefits from LangGraph's explicit graph and checkpoints. For a small, stable route, one orchestrator is simpler and creates fewer state stores and failure boundaries.

In this Stage 4 implementation, the whole LangGraph invocation is the Temporal Activity boundary. Its Pydantic AI agent runs inside the Activity; it is not separately attached to `TemporalDurability` or registered through `PydanticAIPlugin`. Stage 3 demonstrates native Pydantic AI-to-Temporal Activity integration. Stage 4 demonstrates the other valid choice: Temporal retries the graph Activity and LangGraph checkpoints the graph within it. Avoid overlapping retry layers without a deliberate reason because it becomes harder to know which boundary restarted work.

An all-three design with LangChain instead of Pydantic AI is also possible: Temporal owns the outer Workflow, a graph Activity runs a custom LangGraph, and a LangChain `create_agent` graph is the research subgraph. The roles stay the same; the inner agent harness changes. Do not put both LangChain and Pydantic AI around the same research loop unless they represent distinct agent responsibilities.

## Follow the larger case through all four patterns

The case is a three-year cloud identity platform contract. The tool layer can be expanded to gather a legal entity record, audited financials, sanctions checks, SOC 2 evidence, cyber insurance, data-processing terms, subprocessor details, and service references. Each source may respond at a different time. Reports can disagree or be incomplete. The case should preserve evidence and record the conditions attached to the approval.

All four patterns still use one business contract: research creates a validated `VendorRiskReport`; routing follows the shared score bands; final outcomes are approval summary, human decision, or rejection. A production version could evolve the report into nested evidence sections, for example:

```text
VendorRiskReport
├── identity: legal name, registration jurisdiction, beneficial owners
├── financial: liquidity, debt, audited period, confidence
├── compliance: sanctions, certifications, tax status, evidence links
├── security: control findings, incident history, insurance expiry
├── privacy: data classes, regions, subprocessors, DPA status
├── risk_score: integer 0..100
└── flags: list[str]
```

That richer report is still an output schema question. It does not decide whether LangGraph or Temporal should own process state.

### Stage 1 story: one analyst in one application process

Python starts one Pydantic AI research run. The agent calls the mock vendor tool and returns the typed report. Python then routes the case. Northstar at 18 gets an onboarding summary; Redwood at 88 gets a rejection draft. Amber at 54 returns a pause message to the caller.

If the application process dies while Amber waits, the report is gone. The framework did its job: it gave the application a typed agent result. The application did not have durable process state. A learner can see the division between **agent reliability** (valid tools/output) and **workflow reliability** (remembering what happened over time).

### Stage 2 story: a graph with saved evidence state

LangGraph's `research` node calls Pydantic AI and writes the report into graph state. Its conditional edge selects the approval branch for Amber. `interrupt()` yields a review request. The graph checkpointer stores the state using the case's `thread_id`.

After restarting the local process, the caller resumes that same thread with `Command(resume=True)`. LangGraph loads the saved state and continues after the human decision. A crash during an uncheckpointed node can repeat that node; a completed research node remains saved. This gives graph-level checkpoints, not Temporal's distributed durable task queue or event history.

### Stage 3 story: a durable case that can wait for days

The Temporal Workflow starts the case and calls `agent.run()`. Pydantic AI's Temporal capability routes model and tool operations into Activities. The typed report returns to the Workflow, which evaluates the shared risk score. For Amber, it records that approval is needed and waits for a Signal.

The Worker can stop while the Workflow waits. Days later, a reviewer sends an approval Signal. A Worker receives the next workflow task and Temporal replays the code against the saved Event History. The completed research Activity result is already recorded. A timer can also be used for escalation or contract deadlines without keeping a Worker thread occupied.

If a tool Activity fails before it completes, Temporal retries it. If a tool performed an external write before the crash, retry safety depends on an idempotency key or an external deduplication rule. Durable does not mean exactly-once side effects.

### Stage 4 story: durable outer case with a graph inside

The Temporal Workflow schedules one graph Activity. That Activity asks LangGraph to run the inner process using a stable thread ID. The graph's research node calls Pydantic AI. LangGraph saves the report and reaches the human-review interrupt. The Activity returns a pause result to Temporal.

Temporal, not the Activity, waits for the human Signal. When the Signal arrives, Temporal schedules the Activity again with the same graph thread ID and answer. LangGraph loads its own checkpoint and resumes the review node. Temporal remains responsible for the whole case; LangGraph remains responsible for the inner graph.

This pattern has two persistence systems because they remember different things: Temporal remembers the outer Workflow's commands and events; LangGraph remembers the internal graph state. It also has an Activity retry boundary around graph execution. In this code, the Activity is the durable wrapper around the ordinary Pydantic AI call; Stage 3 is where Pydantic AI's native Temporal capability routes the agent's own operations into Activities. Keep the graph thread ID stable, make graph-side effects idempotent, and avoid calling Temporal signals, timers, or workflow functions from graph code.

## How to decide where a new step belongs

Ask these questions in order:

1. **Does this step need model-directed tool use and structured extraction?** Put the agent behavior in Pydantic AI.
2. **Does the step represent a named stage, branch, join, or graph-level pause?** Put the inner process structure in LangGraph if that graph is useful to inspect and maintain.
3. **Must the case survive process/worker replacement, wait for an external event, retry work, or run on a schedule?** Put the durable lifetime in a Temporal Workflow.
4. **Does code do network, database, model, filesystem, or other nondeterministic I/O?** Keep it out of Temporal Workflow code; put it in an Activity or a Pydantic AI operation that the Temporal integration routes through an Activity.
5. **Could the unit run again after a crash?** Make it idempotent, split it at a useful completion boundary, and record enough identifiers to deduplicate side effects.

## Failure and state guide

| Failure point | Stage 1 | Stage 2 | Stage 3 | Stage 4 |
|---|---|---|---|---|
| Process exits after research, before review | Report lost | Report loaded from graph checkpoint | Workflow history restores result | Temporal restores outer state; graph checkpoint holds inner state |
| Tool fails before returning | Python code retries it | Research node retries on a later run, unless retry is added | Activity retry policy retries tool operation | Pydantic/Temporal tool operation retries; graph Activity may also retry |
| Worker stops while waiting for a person | No worker-level durability | Caller must re-invoke the graph | Temporal keeps waiting without a worker thread | Temporal keeps waiting; graph remains paused in its checkpoint |
| Graph Activity fails after some nodes completed | N/A | Completed nodes checkpointed | N/A | Temporal may retry Activity; LangGraph resumes saved nodes by thread ID |
| Side effect succeeds but process crashes before recording completion | May duplicate on manual rerun | May duplicate if node repeats | Activity may be retried; deduplicate externally | Same Activity retry risk; stable graph state does not deduplicate external writes by itself |

## Vocabulary

- **Agent run:** one Pydantic AI execution that may call tools and produces a validated output.
- **Node:** one named LangGraph step that reads/writes graph state.
- **Edge:** a possible transition from one graph node to another.
- **Checkpointer:** a LangGraph component that saves graph snapshots for a thread.
- **Workflow:** deterministic Temporal coordination code that can be replayed from history.
- **Activity:** Temporal's unit for external I/O and retry; a failed Activity may start again.
- **Event History:** Temporal's durable record of Workflow commands, signals, timers, and Activity outcomes.
- **Signal:** an external message delivered to a running Temporal Workflow, such as a human approval.
- **Idempotency:** repeating an operation has the same business effect as running it once.
