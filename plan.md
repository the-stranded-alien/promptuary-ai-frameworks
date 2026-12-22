# Plan: The Dragon Adoption Agency

> **Older plan, kept for the reasons behind the design.** Since 23 December 2026 the course is **Promptuary AI Frameworks**. Guides to each framework come first, and this story comes after them. See README.md and CLAUDE.md for how it is now.

An interactive, story-driven course on four frameworks: **Pydantic AI**, **LangChain**, **LangGraph** and **Temporal**. Each one alone, then every useful pair, every useful trio, then all four together. Every demo runs the real frameworks on your machine, with no API key.

Status: **built.** Run `./start` to see it. The page can also be published on its own, see the README. Combinations marked ✅ have already run in a small test script on your machine (normal path only; crash recovery is tested in build step 1). 🧪 means not run yet. If one fails, the course will say so and show what works instead.

---

## 1. What is here today

| Finding | Evidence | Decision |
|---|---|---|
| Stage 3 (Temporal + Pydantic AI) is broken | Importing `orchestration/temporal_agent_workflow.py` raises `NameError: VendorRiskReport` | Rewrite |
| "Try the pipeline" looks broken | `app.py` calls `lookup_company` and `VendorRiskReport`, and imports neither | Replace |
| Some agent results are not used | Stage 3 discards the agent's answer and calls `make_report()`. The LangChain example does the same | Agent output must drive the outcome |
| The guide says LangChain/LangGraph has no Temporal bridge like Pydantic AI's | Temporal documents a [LangGraph plugin](https://docs.temporal.io/develop/python/integrations/langgraph), package `temporalio-langgraph` | Teach the plugin; keep the old approach as a comparison |
| The UI is mostly text about failures | "Break-it labs" are instructions to follow in a terminal | Make the failures buttons |
| Folder names such as `03_...` cannot be imported normally | Needs `importlib` and re-export files | Use normal package names |
| The folder is not a git repository | `git status` fails | See section 9 |

**Keep:** offline-first, one scenario throughout, typed domain models, a shared policy function, and the Temporal containers you already have running.

---

## 2. The story

You are the new hire at the **Dragon Adoption Agency**. People apply to adopt dragons. You check the applicant, decide, sometimes ask the boss, take the fee, and ship one dragon.

It is a silly setting with the same shape as a real approval process:

| Story | Real concept |
|---|---|
| Checking whether the applicant's home is fireproof | Agent calling tools |
| The application form must be filled in correctly | Structured output and validation |
| "Not enough evidence, look again" | A loop in a graph |
| The boss is away until Thursday | Human in the loop, long waits |
| The office loses power halfway through | Worker crash and recovery |
| **Two dragons arrive at one house** | A retried side effect without idempotency |

Each framework gets one lasting image:

- **Pydantic AI is the clerk.** Uses tools, thinks, returns a correctly completed form.
- **LangGraph is the map on the wall.** Shows the steps, the branches, and where this case is now.
- **Temporal is the logbook.** Records what happened, so work continues after a crash or a long wait.
- **LangChain is the specialist from a partner agency.** Arrives with a big toolbox and a rulebook: `create_agent` is a ready-made agent loop, and middleware adds rules such as limits, retries, redaction and approval.

When both agents appear in one case, they have different jobs: the Pydantic AI clerk investigates the applicant and fills in the form, and the LangChain specialist writes the letter to the applicant with personal details redacted by middleware.

### Three applicants

| Applicant | Situation | Path |
|---|---|---|
| Greta, retired blacksmith | Stone house, fire experience | Approved automatically |
| Milo, lives above a bakery | Mixed evidence | Boss must decide |
| Baron Ash | Three dragons already "went missing" | Rejected |

---

## 3. Chapters

Every chapter has the same rhythm: **a problem → the idea → a live demo → break it → the code → a quick check → official docs**.

### Part 1: Meet each framework

**0. The first day.** Handle one application by hand. A plain Python script does it, then breaks in four ways: a badly filled form, an agent with no limits, an unclear process, and a power cut. Each failure introduces one framework.

**1. Pydantic AI, the clerk**
- Topics: `Agent`, instructions, tools, `RunContext` and dependencies, `output_type`, validation and `ModelRetry`, message history, deferred tools for approval, capabilities, `TestModel` / `FunctionModel`
- Demo: watch the agent loop message by message
- Break it: make the model return `fire_safety: "very"` where a number is required, and watch the validation error go back to the model
- Limit: kill the process and the run is gone

**2. LangChain, the specialist**
- Topics: `create_agent`, models and messages, `@tool`, `response_format`, middleware hooks, built-in middleware (model and tool call limits, retry, fallback, PII detection, summarization, human in the loop), custom middleware, streaming
- Demo: a middleware workbench. Snap rules onto the agent and watch each one act on the loop
- Break it: give the model a tool it calls forever, then add a call limit
- Reveal: `create_agent` returns a compiled LangGraph graph. The page draws its real `model` and `tools` nodes, which leads into the next chapter

**3. LangGraph, the map**
- Topics: state, reducers, nodes, edges, conditional edges, super-steps, checkpointers, threads, `interrupt()`, `Command(resume=...)`, retries, time travel
- Demo: the graph lights up node by node, with state and checkpoints beside it
- Break it: put a side effect before `interrupt()` and see it happen twice, because a resumed node [restarts from its beginning](https://docs.langchain.com/oss/python/langgraph/interrupts#rules-of-interrupts)
- Extra: rewind to an old checkpoint and choose a different ending

**4. Temporal, the logbook**
- Topics: Workflows, Activities, Workers, task queues, Event History, replay, determinism, retries, timeouts, Signals, Queries, Updates, durable timers, idempotency, versioning, continue-as-new
- Demo: the live Event History, read from the real Temporal server
- Break it: **Pull the plug** kills the real worker process. The case waits. Start it again and it continues
- Break it: crash after shipping but before the result is recorded, then switch the idempotency key on and off

### Part 2: Two together

Four frameworks make six pairs. All six are covered, each with an honest verdict.

| Ch. | Pair | How they connect | Verdict | Tested |
|---|---|---|---|---|
| 5 | Pydantic AI + LangChain | The clerk borrows LangChain tools through `tool_from_langchain` | Useful for reusing tools. Do not use two agent loops for one job | ✅ |
| 6 | LangChain + LangGraph | `create_agent` becomes one node in a larger graph | Natural fit: same family | ✅ |
| 7 | Pydantic AI + LangGraph | A graph node calls `agent.run()`; typed output becomes graph state | Good when the process has real branches and loops | 🧪 |
| 8 | Pydantic AI + Temporal | `TemporalDurability` runs model requests and tool calls as Activities | Strong default for one durable agent | 🧪 |
| 9 | LangChain + Temporal | The simplest way runs the agent inside one Activity. See the finding below for finer steps | Works; choose how much may repeat | ✅ |
| 10 | LangGraph + Temporal | Official plugin; each node declares `execute_in: "activity"` or `"workflow"` | Good when a graph must survive crashes and long waits | ✅ |

### Part 3: Three together

Four frameworks make four trios.

| Ch. | Trio | Story | Verdict | Tested |
|---|---|---|---|---|
| 11 | Pydantic AI + LangGraph + Temporal | Clerk investigates, map routes, logbook remembers | The main production example | ✅ |
| 12 | LangChain + LangGraph + Temporal | The same case with the LangChain specialist as the agent | Best if you are already on LangChain | ✅ |
| 13 | Pydantic AI + LangChain + LangGraph | Two agents with different jobs on one map, no logbook | Fine for short work; a crash needs someone to resume it | 🧪 |
| 14 | Pydantic AI + LangChain + Temporal | Two agents called in order from workflow code, no map | Good for straight-line processes: no graph needed | 🧪 |

Chapter 11 also compares two ways to place the agent:

| | A. Agent inside an Activity node ✅ | B. Agent inside a Workflow node ✅ |
|---|---|---|
| Recorded in Temporal | One Activity for the whole agent run | One Activity per model request and tool call |
| Expected after a crash mid-agent | The whole agent run repeats | Only the unfinished step repeats |
| Complexity | Lower | Higher; both plugins on one worker |

### Part 4: All four

**15. The whole agency.** ✅ Temporal keeps the case alive, LangGraph routes it, the Pydantic AI clerk investigates, the LangChain specialist writes the letter. Kill the worker at any point and follow what repeats. Also explains when this is too much.

**16. Which ones do I need?** An interactive chooser: answer a few questions, get a recommendation with reasons, including "none of these". Plus the responsibility table, common mistakes, and a production checklist.

**17. Final shift.** Run your own application through any architecture, cause any failure, and compare the results.

### What the tests already showed

- **`create_agent` cannot be passed directly as a node to Temporal's LangGraph plugin.** It fails with `Node agent must be a RunnableCallable`. Calling the agent from an ordinary node function works
- **LangChain can get one Activity per model and tool call** by taking the graph inside `create_agent` (`agent.builder`) and marking its nodes with `execute_in`. This ran correctly, but I have not found it documented, so it will be labelled experimental
- **All four frameworks ran on one Temporal worker** with the workflow sandbox on. The Pydantic AI steps appeared as separate Activities and the LangChain agent as one
- Temporal also has a separate [Deep Agents plugin](https://docs.temporal.io/develop/python/integrations/deepagents) for LangChain's Deep Agents. The course links to it but does not build on it

---

## 4. Who does what

This table is the spine of the course; the UI highlights the relevant part in each chapter.

| Concern | Pydantic AI alone | LangChain alone | Add LangGraph | Add Temporal |
|---|---|---|---|---|
| Deciding which tool to call | Agent | Agent | Still the agent | Still the agent |
| Valid, typed answer | `output_type` | `response_format` | Still the agent | Still the agent |
| Rules around the agent loop | Capabilities, usage limits | Middleware | Still the agent | Still the agent |
| Order of business steps | Your Python | Your Python | **Graph** | Workflow code, or the graph if you have one |
| State of the case | Your variables | Your variables, or a checkpointer | **Graph state + checkpointer** | **Event History** |
| Retry a flaky call | Agent options or you | Retry middleware or you | Node retry policy | **Activity retry policy** |
| Wait for the boss | Deferred tools; you store the state | Human-in-the-loop middleware + checkpointer | `interrupt()` + saved thread | **Signal + durable wait**, which can answer an `interrupt()` |
| Resume after a crash | Not by default | Needs a checkpointer and someone to resume it | Someone must invoke the thread again | An available Worker picks it up |
| Not shipping two dragons | **You** | **You** | **You** | **You** |

---

## 5. The live demo

One screen, four panels, all driven by real events:

1. **The scene**: applicant, clerk, boss, dragon. Animated by what the backend reports
2. **The active view**: agent messages, graph, or Event History, depending on the chapter
3. **The code**: the exact source being run, with the current section highlighted
4. **What is saved**: what would survive if the process died right now

Controls: start, approve / decline, kill worker, start worker, tool timeout, bad model output, runaway tool loop, crash after shipping, idempotency on/off.

Rules:
- **Nothing pretends to be real.** The frameworks, crashes and histories are real. The model is scripted by default and labelled that way in the UI
- Code shown on the page is read from the files that run, so the two cannot drift apart
- Kill buttons only ever stop the worker processes this app started
- Works with a keyboard, on a small screen, and with reduced motion

---

## 6. Technical design

**Replace Streamlit with FastAPI + plain HTML/CSS/JS.** Streamlit reruns the script on each interaction, which is a poor fit for live event streams and animation. There is no frontend build step.

```text
Browser ── HTTP + Server-Sent Events ── FastAPI
                                          ├── runs Pydantic AI, LangChain and LangGraph
                                          ├── starts / kills the worker process
                                          └── Temporal client ── Temporal server ── Worker
```

```text
ai-frame/
├── plan.md  README.md  start  docker-compose.yml  pyproject.toml
├── agency/
│   ├── domain.py            # models, applicants, policy: no frameworks
│   ├── services.py          # mock checks, shipping ledger, fault switches
│   ├── brain.py             # scripted models, optional real model
│   ├── solo/                # pydantic_agent, langchain_agent, langgraph_flow, temporal_flow
│   ├── pairs/               # six modules, one per pair
│   ├── trios/               # four modules, one per trio
│   ├── all_four.py
│   └── worker.py
├── web/
│   ├── server.py            # API, event stream, worker supervisor
│   └── static/              # page, styles, chapters, demo components
└── tests/
```

- **Models:** scripted with Pydantic AI's `FunctionModel` and a small LangChain equivalent. Setting an environment variable switches to a real provider
- **Shipping ledger:** a small SQLite table, so duplicate dragons are real rows
- **Dependencies to add:** `fastapi`, `uvicorn`, `temporalio-langgraph`, `pytest`. `langgraph-checkpoint-sqlite` stays; `streamlit` goes
- **Already done while researching:** I installed `fastapi`, `temporalio-langgraph`, `pytest` and `pytest-asyncio` into `.venv`. `pyproject.toml` is unchanged

Versions checked in `.venv`: pydantic-ai 2.83.0, pydantic-ai-harness 0.83.0, langchain 1.7.1, langgraph 1.3.5, temporalio 1.38.0, temporalio-langgraph 1.0.0, Python 3.14.

---

## 7. Official sources

Each chapter ends with links, and short attributed quotes appear where the official wording is clearest.

**Pydantic AI:** [overview](https://pydantic.dev/docs/ai/overview/) · [agents](https://pydantic.dev/docs/ai/core-concepts/agent/) · [dependencies](https://pydantic.dev/docs/ai/core-concepts/dependencies/) · [output](https://pydantic.dev/docs/ai/core-concepts/output/) · [tools](https://pydantic.dev/docs/ai/tools-toolsets/tools/) · [deferred tools](https://pydantic.dev/docs/ai/tools-toolsets/deferred-tools/) · [retries](https://pydantic.dev/docs/ai/core-concepts/retries/) · [capabilities](https://pydantic.dev/docs/ai/capabilities/overview/) · [third-party tools](https://pydantic.dev/docs/ai/tools-toolsets/third-party-tools/) · [testing](https://pydantic.dev/docs/ai/guides/testing/) · [durable execution](https://pydantic.dev/docs/ai/capabilities/durable_execution/overview/) · [Temporal](https://pydantic.dev/docs/ai/harness/temporal/)

**LangChain:** [overview](https://docs.langchain.com/oss/python/langchain/overview) · [agents](https://docs.langchain.com/oss/python/langchain/agents) · [tools](https://docs.langchain.com/oss/python/langchain/tools) · [structured output](https://docs.langchain.com/oss/python/langchain/structured-output) · [middleware](https://docs.langchain.com/oss/python/langchain/middleware/overview) · [built-in middleware](https://docs.langchain.com/oss/python/langchain/middleware/built-in) · [human in the loop](https://docs.langchain.com/oss/python/langchain/human-in-the-loop)

**LangGraph:** [overview](https://docs.langchain.com/oss/python/langgraph/overview) · [graph API](https://docs.langchain.com/oss/python/langgraph/graph-api) · [checkpointers](https://docs.langchain.com/oss/python/langgraph/checkpointers) · [interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts) · [fault tolerance](https://docs.langchain.com/oss/python/langgraph/fault-tolerance) · [time travel](https://docs.langchain.com/oss/python/langgraph/use-time-travel)

**Temporal:** [understanding Temporal](https://docs.temporal.io/evaluate/understanding-temporal) · [workflows](https://docs.temporal.io/workflows) · [workflow definition](https://docs.temporal.io/workflow-definition) · [activities](https://docs.temporal.io/activities) · [events](https://docs.temporal.io/workflow-execution/event) · [retry policies](https://docs.temporal.io/encyclopedia/retry-policies) · [activity failures](https://docs.temporal.io/encyclopedia/detecting-activity-failures) · [message passing](https://docs.temporal.io/develop/python/workflows/message-passing) · [timers](https://docs.temporal.io/develop/python/workflows/timers) · [Python sandbox](https://docs.temporal.io/develop/python/best-practices/python-sdk-sandbox) · [LangGraph plugin](https://docs.temporal.io/develop/python/integrations/langgraph)

---

## 8. Build order

The page is up from step 2, so you can watch each chapter arrive.

| Step | Deliverable | Done when |
|---|---|---|
| 1 | Prove the remaining risky parts: every 🧪 above, plus kill and resume for all Temporal combinations | Small scripts run against the real server |
| 2 | Page shell, story opening, live reload | Open in your browser |
| 3 | Domain, services, scripted models | Tests cover all three applicants |
| 4 | Chapter 1: Pydantic AI | Demo runs; validation retry is visible |
| 5 | Chapter 2: LangChain | Middleware workbench runs; the call limit stops the loop |
| 6 | Chapter 3: LangGraph | Pause, resume and time travel work after a restart |
| 7 | Chapter 4: Temporal | Killing the worker loses nothing; double shipping shown and fixed |
| 8 | Chapters 5–10: six pairs | Each has a working demo and one failure to cause |
| 9 | Chapters 11–14: four trios | Each has a working demo; designs A and B compared |
| 10 | Chapter 15: all four | One case survives a crash and a human wait |
| 11 | Chapters 16–17: chooser, final shift | Every architecture can be run from one screen |
| 12 | Remove the old lab, rewrite the README and `./start` | Tests pass; every page and button checked in a browser; doc links resolve |

### Risks

| Risk | Response |
|---|---|
| Crash recovery may differ from the normal path already tested | Tested first for every Temporal combination |
| Eleven combinations could feel repetitive | Same case each time, but each chapter teaches one new idea and shows only the code that changed |
| LangChain's fine-grained Temporal route is undocumented | Labelled experimental; the one-Activity version is the main example |
| The Temporal sandbox may reject some imports | Keep workflow modules small; pass through only what is needed |
| A killed Activity is only noticed when its timeout expires | Short timeouts and a visible countdown |
| Python 3.14 is new for some packages | Pin the versions that pass the tests |

---

## 9. Git

You asked for changes directly on `main`, but this folder is not a git repository and has no remote. My plan:

1. `git init` with branch `main`
2. Commit the current lab unchanged, so nothing is lost
3. Commit each step above directly to `main`

Everything stays local. I will not push anywhere unless you give me a remote and ask.

---

## 10. Not included

Hosting or deployment, user accounts, production Temporal setup, and LangSmith or Logfire accounts. The course links to the official pages for these.
