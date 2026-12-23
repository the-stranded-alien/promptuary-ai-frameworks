# LangGraph in depth

> Everything LangGraph can do, in one long page: every idea, option and default in its official docs, in plain words. Read it from top to bottom once, or jump to a part with the menu “On this page”.

<div class="remember"><p><b>New to LangGraph?</b> Read <a href="#langgraph-intro">the five short lessons</a> first. This page is the reference you come back to. Every part ends with links to the official pages it is based on, and the last part lists every official page.</p></div>

## What LangGraph is, and is not

LangGraph is a library for running a process made of steps that share one notebook. You write the steps as normal functions. LangGraph decides which step runs next, saves the notebook after each round, and can stop and continue.

The docs call it a **low-level orchestration framework and runtime**. “Low-level” means that it doesn’t write prompts for you and doesn’t force one design for your agent. “Runtime” means that it is also the engine that runs the steps.

| It gives you | It leaves to you |
|---|---|
| Saving after every round of steps, so a run can continue | Where the saved data lives: you choose the database |
| Pauses for a person, for minutes or months | The page or message where the person answers |
| Memory inside one conversation and between conversations | What is worth remembering |
| Live output while it runs | The screen that shows it |
| Going back to an earlier point and trying again | A process that is always running: LangGraph doesn’t restart a dead program by itself |

LangGraph needs no other LangChain product. It is often used with them: LangChain for models and tools, LangSmith for traces and hosting, and Deep Agents, a ready-made agent built on top. LangChain’s own `create_agent` returns a LangGraph graph, so everything on this page works on it too.

<div class="remember"><p><b>Do you need it?</b> If your process is a few steps in a fixed order, plain Python is enough. If you already use Pydantic AI, look at <a href="#pydantic-deep">what it does by itself</a> before you add a second framework.</p></div>

Docs: langgraph/overview, langgraph/quickstart, langgraph/case-studies, concepts/products

## Two ways to write it

LangGraph has two styles, and both run on the same engine.

| | Graph API | Functional API |
|---|---|---|
| You write | Steps (**nodes**) and arrows (**edges**) | A normal function with `if`, `for` and calls |
| Shared data | One state that every node reads and updates | Ordinary variables inside the function |
| What is saved | The state, after every round | The result of every `@task` |
| Drawing of the process | Yes | No |
| The docs suggest it for | New agents and processes | Code you already have, also from another framework, that you want to run on LangSmith |

You can mix them: a node can call a `@task`, and a function can call a graph.

```py
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.func import entrypoint, task

@task
def price_of(title: str) -> int:
    return {"Dune": 12}[title]

@entrypoint(checkpointer=InMemorySaver())
def order(titles: list[str]) -> int:
    waiting = [price_of(t) for t in titles]  # all start at the same time
    return sum(w.result() for w in waiting)

order.invoke(["Dune"], {"configurable": {"thread_id": "order-1"}})
```

Docs: langgraph/graph-api, langgraph/functional-api, langgraph/use-graph-api, langgraph/thinking-in-graph-api

## How a run moves: super-steps

A graph runs in rounds, called **super-steps**. The engine behind it is named Pregel, after a Google system for very large graphs. Each round has three parts:

1. **Plan.** Find the nodes that have something new to read.
2. **Execute.** Run all of them at the same time. They can’t see each other’s changes yet.
3. **Update.** Put all their changes into the state, then save.

The run ends when no node has anything left to do. Three things follow from this:

- Nodes that run in the same round are in one super-step. Nodes that run one after the other are in different ones.
- If one node of a round fails, the changes of that round are not applied. The nodes that did finish are remembered, so they don’t run again when you continue.
- Saving happens **between** rounds, never in the middle of a node.

### Channels: what the state is made of

Each key of the state is stored in a **channel**. You rarely name them yourself, but they explain how the state behaves.

| Channel | What it keeps |
|---|---|
| `LastValue` | The newest value. This is what a normal key uses |
| `BinaryOperatorAggregate` | The old value and the new one joined by a function, such as adding. This is what a key with a reducer uses |
| `Topic` | A list of messages between nodes. It can remove doubles or collect everything |
| `DeltaChannel` | Only what changed in each round, so long conversations take less room (beta, from LangGraph 1.2) |

You can build an app directly from channels and Pregel nodes, but the docs advise the Graph API or the Functional API.

Docs: langgraph/pregel, langgraph/graph-api

## State: the shared notebook

The state is a list of names and types. Every node gets the current state and returns only what it wants to change.

- **Its form** can be a `TypedDict` (the usual choice, and the fastest), a dataclass (when you want default values) or a Pydantic model (when you want the values checked).
- With a Pydantic model, the **inputs** of nodes are checked, not what they return, and the result of the graph is not a Pydantic object.

### Reducers: what happens when two updates meet

Without a rule, a new value replaces the old one. A **reducer** is a function that joins them instead.

```py
from operator import add
from typing import Annotated, TypedDict
from langgraph.types import Overwrite

class Basket(TypedDict):
    customer: str                          # replaced
    titles: Annotated[list[str], add]      # joined

def add_book(state: Basket):
    return {"titles": ["Dune"]}

def empty_basket(state: Basket):
    return {"titles": Overwrite([])}       # [] alone would add nothing
```

- If two nodes in one round write to a key **without** a reducer, the run fails with `INVALID_CONCURRENT_GRAPH_UPDATE`.
- Returning an empty list doesn’t clear a joined list. `Overwrite` does. Only one node in a round may use `Overwrite` on the same key.
- For chat messages, use `MessagesState` or the reducer `add_messages`. It adds new messages, replaces a message that has the same id, and accepts short forms such as `{"role": "user", "content": "Hi"}`. `RemoveMessage` deletes one.

### Different views of the state

| You want | You give |
|---|---|
| Callers to send only some keys | `input_schema` |
| Callers to get only some keys back | `output_schema` |
| Two nodes to share a value nobody else sees | A private type in the function’s signature |

These views limit what a node reads and what `invoke` returns. They don’t hide anything from streaming, so don’t put a secret in a private key.

Docs: langgraph/graph-api-state, langgraph/graph-api

## Nodes: the steps

A node is a function, sync or async. It can ask for up to three things: the `state`, the `config` (with the thread id and tags) and the `runtime`.

The `runtime` holds everything that isn’t state:

| In `runtime` | What it is |
|---|---|
| `context` | Values for this run that nodes may read but not change, such as a user id or a database connection |
| `store` | Long-term memory, shared by all conversations |
| `stream_writer` | Sends your own messages to the live output |
| `execution_info` | Thread, run and checkpoint ids, and which try this is |
| `server_info` | The assistant and the signed-in user, when it runs on LangSmith |
| `heartbeat` | Says “I’m still working”, for the idle time limit |
| `drain_requested` | True when somebody asked the run to stop politely |

### What you can set on a node

```py
from langgraph.graph import START, StateGraph
from langgraph.types import CachePolicy, RetryPolicy, TimeoutPolicy

async def ask_warehouse(state: Basket):
    return {"titles": []}

stock = StateGraph(Basket)
stock.add_node(
    "ask_warehouse", ask_warehouse,
    retry_policy=RetryPolicy(max_attempts=5),
    timeout=TimeoutPolicy(run_timeout=60, idle_timeout=10),
    cache_policy=CachePolicy(ttl=120),
)
stock.add_edge(START, "ask_warehouse")
```

| Setting | What it does |
|---|---|
| `retry_policy` | Tries again after an error |
| `timeout` | Stops an attempt that takes too long. Async nodes only |
| `error_handler` | A function that runs when all tries have failed |
| `cache_policy` | Reuses the result for the same input. The graph needs a cache too: `compile(cache=InMemoryCache())` |
| `defer` | Waits until every other branch is done. Useful when branches have different lengths |
| `input_schema` | The part of the state this node reads |
| `destinations` | Tells the drawing where a node can jump to |
| `metadata`, `trace_policy` | Extra facts for traces, and what traces may record |

`set_node_defaults` gives every node the same retry, time limit, cache or error handler. A value on the node itself wins, and a graph inside a graph doesn’t get the defaults of its parent.

### How big should a node be?

A node is where LangGraph saves, tries again and branches. After a pause or an error, a node starts again **from its first line**. So put slow or paid work in its own node, or wrap it in a `@task`, whose result is saved. Make anything that changes the outside world safe to do twice.

Docs: langgraph/graph-api-nodes, langgraph/graph-api, langgraph/thinking-in-graph-api

## Edges, branches and loops

| You want | You write |
|---|---|
| Always go from A to B | `add_edge("a", "b")` |
| Several steps in a row | `add_sequence([a, b, c])` |
| Start and finish | The names `START` and `END` |
| Run B and C at the same time | Two edges out of A |
| Wait for both B and C | `add_edge(["b", "c"], "d")` |
| Choose the next step from the state | `add_conditional_edges("a", choose)`, where `choose` returns a name or a list of names |
| The same step once for each item | Return a list of `Send("check_book", {"title": t})` |
| Change the state **and** choose the next step | Return `Command(update={…}, goto="next")` from the node |
| Leave a graph inside a graph | `Command(goto="desk", graph=Command.PARENT)` |
| Repeat | An edge back to an earlier node, and a condition that ends it |

- A normal edge stays active when a node returns a `Command`. If A has an edge to B and returns `goto="c"`, both B and C run.
- `Send` gives each copy its own small input, and may carry its own time limit.
- A tool can return a `Command` too, to write to the state.

### A loop that never ends

A run stops with `GraphRecursionError` after too many rounds. The normal limit is **10,007** super-steps in the current version, much higher than the 25 that older articles mention. Set your own, much lower one for an agent that pays for each round:

```text
graph.invoke(inputs, {"recursion_limit": 25})
```

A node can read how many rounds are left with `RemainingSteps`, and finish politely before the limit.

Docs: langgraph/graph-api-control-flow, langgraph/graph-api-send-command, langgraph/graph-api

## Common shapes

The docs describe six shapes. All of them are small graphs.

| Shape | What happens | Example in a bookshop |
|---|---|---|
| Prompt chain | Each call uses the answer of the one before | Write a description, then translate it |
| Parallel | Several calls at once, then join | Check price, stock and reviews |
| Routing | One call picks the path | Refund, delivery or question? |
| Orchestrator and workers | One call makes a list, `Send` starts a worker for each item | Write a chapter list, then one summary for each chapter |
| Evaluator and optimiser | One writes, one judges, and it repeats | Improve a letter until it is polite enough |
| Agent | A model chooses tools in a loop until it is done | Answer any customer question |

For the agent shape, `ToolNode` runs the tools that the model asks for. It runs them at the same time, turns errors into messages, and gives tools the state and store. For a normal agent you don’t need to build this: use LangChain’s `create_agent`.

Three long examples in the docs go further: an agent that searches documents, judges them and rewrites the question, an agent that writes database queries with a check before each one, and an email assistant that shows how to design a graph from zero.

Docs: langgraph/workflows-agents, langgraph/agentic-rag, langgraph/sql-agent, langgraph/thinking-in-graph-api

## Checkpoints: saving the state

A **checkpointer** saves the state after every round. Give it to `compile`, and give each conversation its own `thread_id`. The next call with the same id continues where the last one stopped.

```py
from langgraph.checkpoint.memory import InMemorySaver

builder = StateGraph(Basket).add_node(add_book).add_edge(START, "add_book")
graph = builder.compile(checkpointer=InMemorySaver())
config = {"configurable": {"thread_id": "customer-42"}}
```

Four features need one: memory in a conversation, pauses for a person, time travel, and continuing after a crash.

### Where to save

| Package | Saves in | Use it for |
|---|---|---|
| `langgraph-checkpoint` (included) | The program’s memory | Tests. Everything is gone when the program stops |
| `langgraph-checkpoint-sqlite` | One file | Your own computer |
| `langgraph-checkpoint-postgres` | PostgreSQL | Real use |
| `langgraph-checkpoint-mongodb` | MongoDB | Real use |
| `langchain-azure-cosmosdb` | Azure Cosmos DB | Real use on Azure |

The [list of checkpointers](integrations/checkpointers) has more, such as Redis. Database savers need `setup()` once, to make their tables. The savers have async versions for async code.

### How soon to save

| `durability=` | When it saves | If the program dies in the middle |
|---|---|---|
| `"exit"` | Only at the end, at an error or at a pause | The run is lost |
| `"async"` | In the background, while the next round runs | You may lose the last round |
| `"sync"` | Before the next round starts | You continue from the last finished round |

Even with `"sync"`, a program that dies before the first save leaves no trace that the request ever arrived. If that matters, write the request down in your own database first.

### Looking at and changing saved state

| Call | What it does |
|---|---|
| `get_state(config)` | The newest snapshot: values, what runs next, open pauses |
| `get_state_history(config)` | All snapshots, newest first |
| `update_state(config, values)` | Adds a new snapshot with your change. Reducers apply |
| `invoke(None, config)` | Continues a run that stopped |
| `delete_thread(thread_id)` | Removes everything of one conversation |

### Size, safety and your own saver

- Every snapshot holds the full state. Long conversations grow, so delete old threads, or use `DeltaChannel`.
- Values are stored by `JsonPlusSerializer`, which knows LangChain objects, dates and enums. A setting lets it fall back to pickle for others.
- `EncryptedSerializer` encrypts what is saved, with a key you give.
- To save somewhere else, write a class with five methods that store and read snapshots, and test it with the package `langgraph-checkpoint-conformance`.

Docs: langgraph/checkpointers, langgraph/persistence, integrations/checkpointers

## Pauses for a person

`interrupt()` stops the graph inside a node and sends a question out. The state is saved, and nothing runs until somebody answers with `Command(resume=…)` on the same thread. That can be next month, on another computer.

```py
from pydantic import BaseModel
from langgraph.types import Command, interrupt

class Decision(BaseModel):
    approved: bool
    note: str | None = None

def ask_manager(state: Basket):
    answer = interrupt({"question": "Refund £12?"}, response_schema=Decision)
    return {"titles": ["refunded"] if answer.approved else []}

# later:  graph.invoke(Command(resume={"approved": True}), config)
```

With `response_schema`, the answer is checked. A wrong answer raises an error and the pause stays open. Plain JSON Schema is passed on but not checked.

### What people use it for

- **Approve or reject** before something that can’t be undone.
- **Read and change** a text or a state before it is used.
- **Inside a tool**, so the tool always asks, wherever it is used.
- **Ask again** until the answer makes sense: one question for each run of the node, and an edge back to itself.
- **Several questions at once.** When parallel nodes pause, answer them together with their ids: `Command(resume={id1: …, id2: …})`.

### Rules that prevent surprises

1. The node starts again from its first line after the answer. Anything above `interrupt()` runs twice, so make it harmless or move it to another node.
2. Don’t put `interrupt()` inside a `try` that catches every exception. The pause works by raising one.
3. Keep several `interrupt()` calls in one node in the same order each time. Answers are matched by position.
4. Send simple values that can be saved as JSON, not functions or objects.
5. If a node calls another graph that pauses, both the node and the inner node start again from their first line.

`interrupt_before` and `interrupt_after` are something else: fixed stops for looking around while you debug. The docs advise against them for asking people.

Docs: langgraph/interrupts, concepts/human-in-the-loop

## Time travel

Every snapshot is a place you can return to.

- **Replay:** call the graph with the config of an old snapshot. Steps before it are not run again. Steps after it are, with real calls to models and services, and pauses ask again.
- **Fork:** change an old snapshot with `update_state`, then continue from it. The original stays as it was.
- `as_node` says which node your change should seem to come from. That decides what runs next.
- With several questions in a row, fork between them to change a later answer and keep the earlier ones.
- A graph inside a graph counts as one step, unless it has its own memory (`checkpointer=True`). Then you can go back to a point inside it.

Docs: langgraph/use-time-travel, langgraph/checkpointers

## Memory between conversations: stores

A checkpointer remembers one conversation. A **store** remembers facts across all of them.

| | Checkpointer | Store |
|---|---|---|
| Keeps | Snapshots of the state | Facts you choose, as small JSON documents |
| Reaches | One thread | Every thread |
| Used for | Continuing, pausing, going back | Preferences, facts, shared knowledge |

```py
from langgraph.store.memory import InMemoryStore

store = InMemoryStore()
store.put(("customer-42", "likes"), "genre", {"value": "science fiction"})
found = store.search(("customer-42",), limit=10)
```

- Facts live in a **namespace**, like a folder path. A search finds everything that starts with the path you give, so `("customer-42",)` also finds what is in `("customer-42", "likes")`.
- A search stops at `limit` and doesn’t tell you that there was more. Use `offset` to read on.
- Give the store an embedding model and it can search by meaning.
- The order of results differs between stores. Sort them yourself if it matters.
- For real use there are stores for PostgreSQL, Redis and others. You can write your own from `BaseStore`.

### Three kinds of memory

| Kind | What it holds | Example |
|---|---|---|
| Facts (semantic) | Things that are true | “Prefers paperbacks” |
| Experiences (episodic) | How something was done before | A past refund that went well, used as an example |
| Rules (procedural) | How to behave | A prompt that the agent improves |

Facts can be saved **during** the conversation, which is immediate but adds waiting time, or **in the background** afterwards, which is calmer but needs a good moment to run.

### Keeping one conversation short

Models can only read so much. Trim old messages before the call, delete them from the state, or replace them with a summary. All three are explained with code in the docs.

Docs: langgraph/stores, langgraph/add-memory, langgraph/persistence, concepts/memory, concepts/context

## Live output

`stream()` and `astream()` give you what happens while it happens. Choose one or more modes. Pass `version="v2"` and every piece has the same form: a `type`, the `ns` (which inner graph it came from) and the `data`.

| Mode | You get |
|---|---|
| `values` | The full state after each round |
| `updates` | Only what each node changed |
| `messages` | The model’s words as they are written, with the name of the node |
| `custom` | Anything a node or tool sends with `get_stream_writer()` |
| `checkpoints` | Each snapshot, as `get_state()` shows it. Needs a checkpointer |
| `tasks` | The start and end of each node, with results and errors. Needs a checkpointer |
| `debug` | Everything |

```py
for part in graph.stream({"customer": "Ada", "titles": []}, config, stream_mode=["updates", "custom"], version="v2"):
    print(part["type"], part["data"])
```

- `subgraphs=True` also shows what happens inside inner graphs.
- `messages` works even if a node calls the model with `invoke`. Filter by node name or by a tag, or add the tag `nostream` to hide a model’s words.
- With a model that isn’t from LangChain, send its words yourself with `custom`.
- Turn streaming off for a model that can’t do it with `streaming=False` or `disable_streaming=True`.
- On Python older than 3.11, async code must pass `config` along by hand.
- `invoke(..., version="v2")` returns an object with `.value` and `.interrupts`, instead of hiding the pause in the state.

You may meet `stream_events(version="v3")`, called event streaming. The docs now tell you how to move from it to `stream()`.

Docs: langgraph/streaming, migrate/event-streaming

## Graphs inside graphs

A **subgraph** is a graph used as a node. It keeps big systems readable, lets teams work apart, and lets one part have its own private state.

| The two graphs | How to join them |
|---|---|
| Share some keys | `add_node("payment", payment_graph)` |
| Share nothing | A node that translates, calls `payment_graph.invoke(…)`, and translates back |

How much does the inner graph remember? You decide when you compile it:

| `compile(checkpointer=…)` | Can pause? | Remembers its last call? | Same graph twice at once? |
|---|---|---|---|
| `None`, the default | Yes | No, each call starts fresh | Yes |
| `True` | Yes | Yes, for the whole conversation | No, they would write to the same place |
| `False` | No | No | Yes, and it is the fastest |

Only the outer graph needs a real checkpointer. `get_state(config, subgraphs=True)` shows the state inside, if there is any.

Docs: langgraph/use-subgraphs, langgraph/add-memory

## When things go wrong

### Try again

`RetryPolicy` has these settings. A retry only happens for errors that may go away.

| Setting | Default | Meaning |
|---|---|---|
| `max_attempts` | 3 | All tries, with the first one |
| `initial_interval` | 0.5 s | Wait before the second try |
| `backoff_factor` | 2.0 | Each wait is this much longer |
| `max_interval` | 128 s | The longest wait |
| `jitter` | On | Adds a little chance to each wait, so many runs don’t retry at once |
| `retry_on` | A built-in rule | Which errors to retry |

The built-in rule does **not** retry `ValueError`, `TypeError`, `KeyError`, `RuntimeError`, `OSError` and others that usually mean a mistake in the code. For web calls it retries only server errors (5xx). Several policies can be given as a list, and the first that fits is used.

A node may run more than once, so send an **idempotency key** with a payment: the same key means “this is the same payment”. Save the key in the state in an earlier node, so it survives.

### Stop waiting

- `run_timeout` limits one try, whatever happens.
- `idle_timeout` limits the time without any sign of life. New output, a state change or `runtime.heartbeat()` starts the clock again.
- Both raise `NodeTimeoutError`, which is tried again under the normal rule. They need async nodes.

### Do something else

```py
from langgraph.errors import NodeError

def refund_failed(state: Basket, error: NodeError) -> Command:
    return Command(update={"titles": Overwrite([])}, goto="tell_customer")
```

An `error_handler` runs after the last try. It can change the state and choose where to go, for example to undo earlier steps. If the program dies during the handler, it gets the same error again when the run continues. A pause is not an error, so `interrupt()` never goes to the handler.

If a model made a mistake it can fix, such as a bad tool argument, don’t raise at all: put the error text in the state and go back to the model. Let truly unexpected errors stop the run, so you notice them.

### Stop politely

A server that is about to restart can ask a run to finish its current round, save and stop:

```py
import signal
from langgraph.errors import GraphDrained
from langgraph.runtime import RunControl

control = RunControl()
signal.signal(signal.SIGTERM, lambda *_: control.request_drain("restart"))
try:
    graph.invoke({"customer": "Ada", "titles": []}, config, control=control)
except GraphDrained:
    pass  # saved: continue later with graph.invoke(None, config)
```

It never cuts a node off in the middle, and a node that is trying again finishes its tries first.

Docs: langgraph/fault-tolerance, langgraph/graph-api-nodes

## The Functional API in detail

- `@entrypoint` marks the main function. It takes **one** input. Ask for `previous`, `config`, `store`, `writer` or `runtime` by name to get them.
- `previous` is what the last run on this thread returned. With `entrypoint.final(value=…, save=…)` you return one thing and remember another.
- `@task` marks a piece of work whose result is saved. A call gives you something to wait for: `.result()`, or `await`. Tasks take retry, cache and time limit settings, as nodes do.
- `interrupt()`, `Command(resume=…)` and all stream modes work here too.

After a pause, the function runs **again from the first line**, and finished tasks give back their saved results. So:

1. Put everything that changes the world or can differ, such as sending, writing, the time or a random number, inside a task.
2. Make what goes in and out of the entrypoint and tasks savable as JSON.
3. Make a task safe to run twice: it may have started and died before its result was saved.

Docs: langgraph/functional-api, langgraph/backward-compatibility

## Drawing your graph

`graph.get_graph().draw_mermaid()` gives the drawing as text for any Mermaid viewer. `draw_mermaid_png()` makes a picture, by default through the website mermaid.ink, so use the Pyppeteer or Graphviz way if your process is private. Add `xray=True` to see inside inner graphs. A node that returns a `Command` needs a return type such as `Command[Literal["ship", "ask"]]`, or its arrows are missing.

Docs: langgraph/graph-api-visualize

## Testing

- Build the graph fresh in each test, with a new `InMemorySaver`.
- Test one node by itself: `graph.nodes["ask_warehouse"].invoke(state)`. This skips the checkpointer.
- Test a part: use `update_state(…, as_node="a")` to pretend that A has just run, then `invoke(None, config, interrupt_after="c")`.
- Replace the model with a fake one from LangChain, so tests are quick and free.

Docs: langgraph/test, langchain/test/unit-testing

## Changing a graph that is already in use

A new version of your code meets conversations saved by the old one. LangGraph always runs the newest code.

| Change | Finished threads | Paused threads |
|---|---|---|
| Add a node, change arrows | Safe | Safe |
| Rename or remove a node | Safe | Breaks, if that node is next |
| Add a state key | Safe | Safe, if it may be missing |
| Rename a state key | Its old value is lost | Its old value is lost |
| Make an optional key required, or change its type | May break | May break |

- Keep an old node as an empty one until nobody is waiting in it. You can search for paused threads first.
- If a change is allowed but would change the **meaning** for people who are in the middle, save a version number in the state and let old threads take the old path.
- In the Functional API, and in nodes with tasks or several pauses, don’t change the order of tasks and pauses for threads that are running. Results are matched by position.

LangGraph has no tool that keeps old workers for old runs. Temporal does: see [Worker Versioning](https://docs.temporal.io/worker-versioning).

Docs: langgraph/backward-compatibility, langgraph/graph-api

## From your computer to real use

### What a project looks like

A LangGraph app has your graphs, a file with the packages, perhaps a `.env` with secrets, and `langgraph.json`, which names them:

```text
{
  "dependencies": ["."],
  "graphs": {"desk": "./shop/desk.py:graph"},
  "env": ".env"
}
```

### Run it and look inside

`langgraph new` makes a project from a template. `langgraph dev` starts a local **Agent Server** at port 2024, which keeps everything in memory. **Studio**, a free page from LangSmith, connects to it. There you see the graph, run it step by step, change the state, answer pauses with a form, and start again from any point.

### Put it online

You can run a graph inside any Python web server: it is a library. LangSmith sells the Agent Server as a service, with a queue, saved threads, scheduled runs and several copies. You can also run that server on your own machines; read its licence terms first. Without it, **you** bring the queue, the restart after a crash and the scaling.

### See what happened

Set `LANGSMITH_TRACING=true` and an API key, and each run is recorded in LangSmith. You can record only some runs, add tags, send runs to a chosen project, and use an **anonymizer** to hide private data before it leaves.

Docs: langgraph/application-structure, langgraph/local-server, langgraph/studio, langgraph/deploy, langgraph/observability

## Showing a graph on a web page

LangChain’s packages for React, Vue, Svelte and Angular have `useStream`, which connects a page to a running graph. The LangGraph docs show two things that a normal chat window can’t do:

- **A card for each step.** `stream.subgraphs` lists the nodes as they start, each with its status (running, complete or error) and its own messages, so you can draw a progress bar for the process.
- **Your own live data.** `useChannel` collects what nodes send with the stream writer, for example “42 of 100 books checked”. `useChannelEffect` runs code for each piece without drawing the page again.

Messages, tool cards, approval forms, rejoining and time travel come from LangChain’s side: see [LangChain in depth](#langchain-deep).

Docs: langgraph/frontend/overview, langgraph/frontend/graph-execution, langgraph/frontend/custom-stream-channels, langgraph/ui

## Errors you may meet

| Error | What it usually means |
|---|---|
| `GRAPH_RECURSION_LIMIT` | A loop doesn’t end, or your limit is too low |
| `INVALID_CONCURRENT_GRAPH_UPDATE` | Two nodes wrote to the same key in one round. Add a reducer |
| `INVALID_GRAPH_NODE_RETURN_VALUE` | A node didn’t return a dictionary of changes |
| `MISSING_CHECKPOINTER` | You used a pause or history without a checkpointer |
| `MULTIPLE_SUBGRAPHS` | One node called several inner graphs that keep memory |
| `INVALID_CHAT_HISTORY` | A tool request in the messages has no answer |
| `EmptyInputError` | You tried to continue a thread that was never saved |

Two more from practice: a `thread_id` that is too long for the PostgreSQL column fails, so use a short id. And `MemorySaver`, the old name of `InMemorySaver`, forgets everything on restart.

Docs: common-errors, langgraph/persistence

## Versions and moving up

LangGraph 1.0 is a long-term version. It kept the graph API as it was. `create_react_agent` is deprecated: use LangChain’s `create_agent`. The package `langgraph-supervisor` is no longer maintained: wrap agents as tools instead. From 1.3, LangGraph needs Python 3.11 or newer.

| Came with | Feature |
|---|---|
| 1.1 | `version="v2"` for streams and `invoke` |
| 1.2 | Time limits, error handlers, node defaults, polite stopping, `DeltaChannel`, typed answers to pauses (1.2.12) |
| 1.3 | Python 3.11 as the minimum |

Docs: migrate/langgraph-v1, releases/langgraph-v1, migrate/langgraph-supervisor, releases/changelog, versioning, release-policy

## Using it with Temporal

Temporal has an official plugin for LangGraph. Each node or task says where it runs: `"activity"` for work that touches the outside world, `"workflow"` for quick decisions. Temporal then brings retries, timeouts and the restart after a crash. Pauses are answered through Temporal messages, only the `custom` stream mode is passed on, and LangGraph stores are not supported. The course has a full lesson: [LangGraph + Temporal](#langgraph-temporal).

## Every official page

These are all the LangGraph pages in the official docs on 23 December 2026. The parts above explain them. The list is here so you can check that nothing is missing.

@index
