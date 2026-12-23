# Temporal in depth

> Everything in Temporal’s official docs for a Python developer, in plain words: Workflows, Activities, messages, time, versions, Workers, Nexus, running the server, Temporal Cloud, the design patterns and what can go wrong.

<div class="remember"><p><b>New to Temporal?</b> Read <a href="#temporal-intro">the short lessons</a> first. This page is the reference you come back to. Every part ends with links to the official pages it is based on, and the last part lists every official page.</p></div>

## The idea

Temporal makes a program finish, even if the computer below it dies. The docs call this **durable execution**. You write normal code. Temporal writes down each thing that happened. If the program stops, another computer reads the notes and continues at the same place.

| You would normally build | With Temporal |
|---|---|
| A table with the status of each order | The code’s own variables are the status |
| A loop that tries again, with waits | A retry policy |
| A nightly job that looks for stuck orders | A timer that wakes up by itself |
| A queue and its workers | Task Queues |
| A log of who did what | The Event History |

Temporal is open source (MIT). It isn’t made for AI, but an agent is a long process that calls unreliable services, and that fits well.

### The five parts

| Part | What it is | Who runs it |
|---|---|---|
| **Workflow** | The plan: your code that decides what happens next | Your Worker |
| **Activity** | One piece of work that touches the outside world | Your Worker |
| **Worker** | Your program. It asks for work and does it | You |
| **Temporal Service** | The server and its database. It keeps the notes and hands out work | You, or Temporal Cloud |
| **Client** | Code that starts Workflows and talks to them | Your website or script |

**The Service never runs your code and never sees it.** Workers call the Service, not the other way round, so your computers need no open door to the outside.

Docs: temporal, durable-execution, evaluate, evaluate/why-temporal, evaluate/understanding-temporal, evaluate/features, evaluate/features/core-primitives, evaluate/use-cases-design-patterns, encyclopedia, encyclopedia/architecture/temporal-architecture, encyclopedia/architecture/temporal-sdks, workflow-activity

## Setting it up

```sh
brew install temporal
pip install temporalio
temporal server start-dev --db-filename temporal.db
```

That starts a server for your own computer on port 7233 and a web page on port 8233. Without `--db-filename`, everything is forgotten when it stops. It is not for real use.

Here is a complete small program:

```py
from datetime import timedelta
from temporalio import activity, workflow

@activity.defn
async def send_receipt(order_id: str) -> str:
    return f"receipt for {order_id} sent"

@workflow.defn
class OrderWorkflow:
    @workflow.run
    async def run(self, order_id: str) -> str:
        return await workflow.execute_activity(
            send_receipt, order_id, start_to_close_timeout=timedelta(seconds=30)
        )
```

A Worker offers both on a Task Queue, and a Client starts one:

```py
from temporalio.client import Client
from temporalio.worker import Worker

async def main():
    client = await Client.connect("localhost:7233")
    async with Worker(client, task_queue="orders", workflows=[OrderWorkflow], activities=[send_receipt]):
        print(await client.execute_workflow(OrderWorkflow.run, "7", id="order-7", task_queue="orders"))
```

### Settings outside the code

`ClientConfig.load_client_connect_config()` reads the address, Namespace and keys from environment variables or a file `temporal.toml` with profiles. The command line and all SDKs read the same file. Environment variables win over the file.

Docs: quickstarts, develop, develop/python, develop/python/set-up-your-local-python, develop/run-a-development-server, develop/environment-configuration, references/client-environment-configuration, develop/python/client, develop/python/client/temporal-client, encyclopedia/temporal-client, demos/standalone-activities, with-ai

## How it survives: Event History and replay

Each step of a Workflow is written into its **Event History**: started, Activity scheduled, Activity finished, timer fired, message received.

When a Worker has to continue a Workflow it doesn’t have in memory, it runs your Workflow code **again from the first line**. This is called **replay**. Each time the code asks for something that already happened, it gets the result from the History, without doing it again. In a moment the code is where it stopped.

### The one hard rule: determinism

Replay only works if the code asks for the same things in the same order. So a Workflow must not contain anything that can differ between two runs.

| Not in a Workflow | Use instead |
|---|---|
| Web calls, databases, files, models | An Activity |
| `datetime.now()` | `workflow.now()` |
| `random`, `uuid4()` | `workflow.random()`, `workflow.uuid4()` |
| `time.sleep()` | `asyncio.sleep()`. In a Workflow it is a durable timer |
| Threads, global variables | `asyncio` tasks and the Workflow’s own fields |
| `asyncio.wait`, looping over a `set` | `workflow.wait`, a list |

If the order does change, Temporal raises a **non-determinism error** and the Workflow waits until the code is right again.

Python runs Workflow code in a **sandbox** that catches many mistakes. It isn’t perfect protection. Libraries you know to be safe are passed through:

```text
with workflow.unsafe.imports_passed_through():
    from pydantic import BaseModel
```

You can test old Histories against new code with `Replayer` before a release.

### Commands, Events and Tasks

Three words you meet in the docs and in the web page:

- **Command:** what the Workflow asks for, such as `ScheduleActivityTask` or `StartTimer`.
- **Event:** what the Service wrote down, such as `ActivityTaskCompleted`.
- **Task:** a piece of work for a Worker: a Workflow Task (“decide what is next”), an Activity Task or a Nexus Task.

After a Workflow Task, the Worker keeps the Workflow in memory and gets its next Tasks first. This is **Sticky Execution**. It saves replays. If the Worker is gone, the Task goes to any other after a few seconds (10 in the Python SDK).

Docs: encyclopedia/event-history, encyclopedia/event-history/event-history-python, encyclopedia/architecture/how-temporal-works, workflow-execution/event, references/commands, references/events, tasks, sticky-execution, develop/python/best-practices/python-sdk-sandbox, develop/python/best-practices/debugging

## Workflows

A Workflow is a class with one `@workflow.run` method. Use one object as input and one as output, so you can add fields later.

### Ids

- The **Workflow Id** is yours: use something with meaning, like `order-7`. Only one Workflow with that id can be open in a Namespace, so starting twice by accident is harmless.
- The **Run Id** is made by Temporal for each run. Don’t build logic on it.

| Setting | Question | Choices |
|---|---|---|
| Reuse policy | An old one with this id has **finished**. May I start again? | Allow (default), only if it failed, never |
| Conflict policy | One is **still running**. What now? | Fail (default), use the running one, terminate it |

### How a Workflow ends

Completed, Failed, Canceled, Terminated, Timed Out, or Continued-As-New. A Workflow that is stopped at a bug in your code is still **Running**: Temporal tries the step again and again until you fix the code.

### Limits to know

| What | Limit |
|---|---|
| Events in one run | 51,200, with a warning from 10,240 |
| Size of one History | 50 MB, with a warning from 10 MB |
| Unfinished Activities, children, signals or cancel requests at a time | 2,000 of each |
| One input or result | 2 MB, with a warning from 512 KB |
| One message to the server | 4 MB |
| Id length | 1,000 characters |
| Open Workflows | No limit |

### Continue-As-New

Before the History gets too long, a Workflow can finish and start again as a fresh run with the same id, taking its state along. `workflow.info().is_continue_as_new_suggested()` says when. Wait first until all message handlers are done, with `workflow.all_handlers_finished`.

### Time limits

A Workflow can have a limit for the whole chain, for one run, and for one Workflow Task (10 seconds by default). The docs advise **not** to set the first two: a durable process should wait as long as it must. Use a timer if something should happen after some time.

### Details for the web page

Give a Workflow a summary and details in Markdown (`static_summary`, `static_details`, `workflow.set_current_details`), and timers and Activities a summary. People looking at the web page will thank you.

Docs: workflows, workflow-definition, workflow-execution, workflow-execution/workflowid-runid, workflow-execution/limits, workflow-execution/continue-as-new, develop/python/workflows, develop/python/workflows/basics, develop/python/workflows/continue-as-new, develop/python/workflows/timeouts, encyclopedia/detecting-workflow-failures, develop/python/platform/enriching-ui, dynamic-handler

## Activities

An Activity is a normal function with `@activity.defn`. It may do anything. It is tried again after an error, so it must be safe to do **more than once**. This is called **idempotent**. A common way: send the payment service a key made from the Workflow Run Id and the Activity Id.

### Async or not

| Kind | Runs in | Use it for |
|---|---|---|
| `async def` | The Worker’s event loop | Libraries that are truly async. One blocking call stops everything |
| `def` | A thread pool you give the Worker | Everything else. The safer choice |
| `def` in a process pool | Other processes | Heavy calculation |

### Four time limits

| Limit | From, to | Use |
|---|---|---|
| Start-To-Close | One try, start to end | **Always set this one** |
| Schedule-To-Close | First request to final end, with all tries | “It must be done within an hour” |
| Schedule-To-Start | Waiting in the queue | Rarely. Good for queues of one computer |
| Heartbeat | Between two signs of life | Work that takes minutes or hours |

You must set Start-To-Close or Schedule-To-Close.

### Signs of life

`activity.heartbeat(position)` tells the Service that the Activity is alive. Two more things come with it: the next try can read the last position with `activity.info().heartbeat_details` and go on from there, and only an Activity that sends signs of life hears that it was cancelled.

### Tries

| Setting | Default |
|---|---|
| First wait | 1 second |
| Each wait longer by | 2 times |
| Longest wait | 100 times the first |
| Most tries | No limit |
| Errors that aren’t tried again | None |

- An error that can’t get better: `raise ApplicationError("no such card", non_retryable=True)`.
- An error that says when to come back: `next_retry_delay=timedelta(seconds=60)`.
- An error you expect and don’t want in the alarms: category **benign**.
- **Workflows** are not tried again by default, and should not be. Their code would only fail again.

### Special kinds

| Kind | What it is | Use it when |
|---|---|---|
| **Local Activity** | Runs inside the Workflow’s Worker, without a trip through the Service | Many quick calls. If the Worker dies in the middle, it may run again |
| **Asynchronous completion** | The function ends, and something else reports the result later | An outside system calls you back |
| **Standalone Activity** | An Activity started by a Client, without a Workflow | A simple job queue: send an e-mail, process a file |
| **Dynamic Activity** | One function that takes any name not known otherwise | Plug-ins |

A **Standalone Activity** has its own id, retries, time limits, priority and place in the web page. If the job needs more than one step, use a Workflow. There is a guide for coming from Celery.

### Controls for people

From the command line or the web page you can pause an Activity, continue it, reset its tries, and change its time limits while it is trying. Standalone ones can also be cancelled, terminated and deleted. Pausing doesn’t stop a try that is running, unless it sends signs of life.

Docs: activities, activity-definition, activity-execution, local-activity, standalone-activity, evaluate/features/job-queue, guides/celery-to-standalone-activity, develop/python/activities, develop/python/activities/basics, develop/python/activities/execution, develop/python/activities/timeouts, develop/python/activities/asynchronous-activity, develop/python/activities/benign-exceptions, develop/python/activities/standalone-activities, develop/python/activities/standalone-activities-quickstart, develop/python/best-practices/python-sdk-sync-vs-async, encyclopedia/detecting-activity-failures, encyclopedia/retry-policies, evaluate/features/timeouts-and-retries, activity-operations, activity-operations/pause, activity-operations/unpause, activity-operations/reset, activity-operations/update-options, activity-operations/request-cancel, activity-operations/terminate, activity-operations/delete, demos/activity-retry-simulator

## Failures

| Failure | Where it comes from |
|---|---|
| `ApplicationError` | Your own code |
| `ActivityError` | Wraps the reason an Activity finally failed. Look at `.cause` |
| `ChildWorkflowError`, `NexusOperationError` | The same for children and Nexus |
| `TimeoutError` | One of the time limits |
| `CancelledError` | Somebody asked to stop |
| `TerminatedError` | Somebody ended it by force |
| `ServerError` | The Service itself |

In a **Workflow** there is an important difference:

- An `ApplicationError` (or another Temporal failure) **fails the Workflow**. Use it for business reasons: “card refused”.
- Any other Python exception is seen as a **bug**. The Workflow stays open and the step is tried again, so you can fix the code and nothing is lost.

A failure’s text and stack trace are not encrypted unless you tell the Failure Converter to do it.

Docs: encyclopedia/failures-and-error-handling, encyclopedia/application-failures, references/failures, references/workflow-task-errors, failure-converter, best-practices/error-handling, develop/python/best-practices/error-handling

## Talking to a running Workflow

| | Signal | Query | Update |
|---|---|---|---|
| Purpose | Tell it something | Ask it something | Change something **and** get an answer |
| Changes state | Yes | Never | Yes |
| Sender waits | No | Yes | Yes, until accepted or finished |
| In the History | Yes | No | Yes, unless refused |
| Works after the end | No | Yes, while the History is kept | No |
| Needs a Worker | Not to send | Yes | Yes |

```py
@workflow.defn
class RefundWorkflow:
    def __init__(self) -> None:
        self.approved: bool | None = None

    @workflow.run
    async def run(self, order_id: str) -> str:
        await workflow.wait_condition(lambda: self.approved is not None)
        return "refunded" if self.approved else "refused"

    @workflow.signal
    def remind(self) -> None: ...

    @workflow.query
    def status(self) -> str:
        return "waiting" if self.approved is None else "decided"

    @workflow.update
    async def decide(self, approved: bool) -> str:
        self.approved = approved
        return "noted"

    @decide.validator
    def check(self, approved: bool) -> None:
        if self.approved is not None:
            raise ValueError("already decided")
```

- A **validator** can refuse an Update before anything is written. It must not change state.
- Handlers may be async and call Activities. Then several can run at once: protect shared data with `asyncio.Lock`.
- **Signal-With-Start** and **Update-With-Start** start the Workflow if it isn’t running yet, and deliver the message, in one step.
- One Workflow can have 10 Updates at a time and 2,000 in one run.
- A Workflow can signal another Workflow. For an Update from one Workflow to another, send it from an Activity.

### Workflow Streams

An add-on in the Python SDK that turns a Workflow into a small live channel, for example for the words of a model. Activities and Clients publish, web pages listen and can continue after a break. It is made for tens of listeners per Workflow, not thousands.

Docs: encyclopedia/workflow-message-passing, evaluate/features/workflow-message-passing, sending-messages, handling-messages, develop/python/workflows/message-passing, workflow-streams, develop/python/workflows/workflow-streams

## Stopping and pausing

| | Cancel | Terminate | Pause |
|---|---|---|---|
| The code notices | Yes, and may clean up | No | No |
| Works if the Workflow is stuck | No | Yes | Yes |
| Can go on afterwards | No | No | Yes |

- **Cancel** raises `asyncio.CancelledError` in the Workflow. Clean up in `finally`. Protect steps that must finish with `asyncio.shield`.
- **Reset** starts a new run from an earlier point of the History. Good after a bug.
- **Pause** stops one Workflow from doing new steps. Activities that are running finish. It must be switched on, and it is a tool for people, not for code.

Docs: encyclopedia/workflow/cancellation-and-termination, evaluate/features/cancellation-and-termination, develop/python/workflows/cancellation, encyclopedia/workflow/workflow-pause

## Time: timers, delays and Schedules

- **Timer:** `await asyncio.sleep(30 * 24 * 3600)` really waits 30 days. No Worker has to run in the meantime. A shorter way to wait for a thing **or** a time is `workflow.wait_condition(…, timeout=…)`.
- **Start Delay:** the Workflow is created now and begins later. A Signal-With-Start wakes it early.
- **Schedule:** starts a Workflow again and again, by interval or calendar, with time zones.

What a Schedule does if the last run isn’t finished:

| Policy | The new run |
|---|---|
| Skip (default) | Isn’t started |
| Buffer one | Starts after the last one. One at most waits |
| Buffer all | All wait in line |
| Cancel other | The old one is asked to stop, then the new one starts |
| Terminate other | The old one is ended at once |
| Allow all | Runs beside the old one |

A Schedule can also be paused, started by hand, spread with a little chance (jitter), limited to a number of runs, stopped after a failure, and **backfilled** for days that were missed. The catch-up window says how old a missed run may be, one year by default. **Cron Jobs** are the older, simpler way. Take Schedules.

Docs: schedule, evaluate/features/schedules, develop/python/workflows/schedules, cron-job, workflow-execution/timers-delays, develop/python/workflows/timers

## Workflows that start Workflows

A **Child Workflow** has its own id, History and Worker. Use one to split very large work, to give a part its own life, or to let another team’s Workers do it. To keep code tidy, normal functions and Activities are enough. One parent should have at most about 1,000 children.

| Parent Close Policy | When the parent ends, the child is |
|---|---|
| Terminate (default) | Ended |
| Request cancel | Asked to stop |
| Abandon | Left alone |

Docs: child-workflows, parent-close-policy, evaluate/features/child-workflows, develop/python/workflows/child-workflows

## Workers and Task Queues

A **Task Queue** is a named waiting line. It appears when somebody uses it. Workers ask for work (**long polling**), so a slow Worker just takes less.

- All Workers on one queue must know the same Workflows and Activities.
- A wrong queue name isn’t an error. The work simply waits. Put names in one constant.
- Use different queues for different needs: computers with a GPU, a slow service, one team.
- **Sessions of one computer:** give each Worker its own extra queue, and send there what must stay on the same disk.

### Fair and urgent work

- **Priority** from 1 (first) to 5, normally 3. Smaller numbers go first.
- **Fairness** gives each customer a key, and if you like a weight, so one large customer can’t block the others.
- **Rate limits** on a queue cap how many Activities start each second, for all Workers together.

### Tuning

| Setting | Meaning | Python default |
|---|---|---|
| `max_concurrent_workflow_tasks` | Workflow steps at once | 100 |
| `max_concurrent_activities` | Activities at once | 100 |
| `max_concurrent_local_activities` | Local ones at once | 100 |
| `max_cached_workflows` | Workflows kept in memory | 1,000 |

Instead of fixed numbers, a **resource-based tuner** aims at a share of processor and memory, and **poller autoscaling** adjusts how often a Worker asks. Look first at two numbers: how long work waits (`schedule_to_start_latency`) and how many slots are free.

### Stopping a Worker

On a stop signal, a Worker takes no new work and gives running Activities the time in `graceful_shutdown_timeout`. What isn’t done is tried again elsewhere. In Python this time is **zero** unless you set it. Give it a little less than your platform waits before it kills the program.

Docs: workers, task-queue, task-queue/naming, task-routing, develop/python/workers, develop/python/workers/run-worker-process, encyclopedia/workers/worker-shutdown, develop/task-queue-priority-fairness, demos/priority-fairness-walkthrough, develop/worker-performance, develop/worker-performance/configuration, develop/worker-performance/metrics, develop/worker-performance/runtime-tuning, develop/worker-performance/task-queues, develop/worker-performance/workflow-cache, develop/worker-tuning-reference, demos/worker-tuning-simulator, best-practices/worker, best-practices/worker-alerting

## Serverless Workers

Temporal can start a Worker only when there is work, and pay nothing while it is quiet.

| Where | Longest run | Notes |
|---|---|---|
| AWS Lambda | 15 minutes for one start | Longer Activities need another place |
| Amazon Bedrock AgentCore | 8 hours | Made for agents |
| Google Cloud Run | A pool that grows and shrinks | |
| Modal | Set by you | Python only |

They need Worker Versioning, because Temporal must know which code to start. For steady work, normal Workers are simpler and faster.

Docs: serverless-workers, serverless-workers/aws-lambda, serverless-workers/agentcore, serverless-workers/cloud-run, serverless-workers/modal, serverless-workers/high-availability, evaluate/features/serverless-workers, demos/serverless-workers, develop/python/workers/serverless-workers, develop/python/workers/serverless-workers/aws-lambda, develop/python/workers/serverless-workers/agentcore, develop/python/workers/serverless-workers/cloud-run, develop/python/workers/serverless-workers/modal, production-deployment/worker-deployments/serverless-workers, production-deployment/worker-deployments/serverless-workers/aws-lambda, production-deployment/worker-deployments/serverless-workers/agentcore, production-deployment/worker-deployments/serverless-workers/cloud-run, production-deployment/worker-deployments/serverless-workers/modal

## Changing code while Workflows run

An order that started last month meets this month’s code. If the steps changed, replay breaks. There are two ways to prevent that.

### Worker Versioning: old runs keep old Workers

Each release gets a **Build Id**. Each Workflow type says how it behaves:

| Behaviour | Meaning | Good for |
|---|---|---|
| **Pinned** | A run stays on the version it started with | Runs shorter than the time between releases |
| **Auto-upgrade** | A run moves to the newest version. You still need patches | Runs that take weeks |

You make a version **Current** (all new runs) or **Ramping** (a few percent first). Old versions are **Draining** while runs are left and **Drained** when you may switch them off. A very long pinned Workflow can move at its next Continue-As-New. On Kubernetes, a controller does all this for you.

### Patching: one code for both

```text
if workflow.patched("ask-manager"):
    await workflow.execute_activity(ask_manager, …)
```

Old runs skip the block, new ones enter it. When no old run is left, change to `workflow.deprecate_patch("ask-manager")`, and later remove it.

The oldest way is to copy the class to `OrderWorkflowV2`. It works, but you have two of everything. In every case, replay some real Histories in your tests before a release.

Docs: worker-versioning, patching, develop/safe-deployments, develop/python/workflows/versioning, production-deployment/worker-deployments, production-deployment/worker-deployments/worker-versioning, production-deployment/worker-deployments/worker-versioning/configure-worker, production-deployment/worker-deployments/worker-versioning/roll-out-and-pin, production-deployment/worker-deployments/worker-versioning/sunset-and-gc, production-deployment/worker-deployments/worker-versioning/upgrade-on-continue-as-new, production-deployment/worker-deployments/unversioned-to-versioned-migration, production-deployment/worker-deployments/recover-pinned-workflows, production-deployment/worker-deployments/kubernetes-controller, production-deployment/worker-deployments/deploy-workers-to-aws-eks

## Data: forms, secrets and large files

Everything you give to a Workflow or Activity is stored. It passes three stations:

1. **Payload Converter:** turns your object into bytes, normally JSON. For Pydantic models use `pydantic_data_converter`.
2. **Payload Codec:** changes the bytes, for example encrypts or shrinks them. Temporal has none switched on.
3. **External Storage:** puts large data (more than 256 KiB by default) somewhere like Amazon S3 and keeps only a ticket.

- With an encrypting codec, **Temporal sees only scrambled data**. The key stays with you.
- A **Codec Server** is a small web service of yours that lets the Temporal web page and command line show readable data to people you allow.
- **Not** encrypted: Workflow Ids, type names, queue names and Search Attributes. Never put private data in them.
- The **Temporal Proxy** is a program between your Workers and the Service that can encrypt or shrink for all of them, so not every program has to.

Docs: dataconversion, default-custom-data-converters, payload-converter, payload-codec, codec-server, remote-data-encoding, key-management, external-storage, evaluate/features/data-encryption, develop/python/data-handling, develop/python/data-handling/data-conversion, develop/python/data-handling/data-encryption, develop/python/data-handling/external-storage, production-deployment/data-encryption, production-deployment/temporal-proxy, production-deployment/temporal-proxy/configure, production-deployment/temporal-proxy/codec-server, production-deployment/temporal-proxy/encrypt-payloads, production-deployment/temporal-proxy/compress-payloads, production-deployment/temporal-proxy/deploy-kubernetes, production-deployment/temporal-proxy/sizing-and-performance, troubleshooting/blob-size-limit-error

## Seeing and finding

- **Web page:** every Workflow with its History, inputs, waiting Activities, Workers and Schedules. You can start, signal, cancel, terminate and reset from it. [The tour](#temporal-ui) shows it.
- **Search Attributes** are labels you can search by. Some exist already, such as type, status and start time. Add your own (text, keyword, number, yes or no, date, list of keywords), for example the customer number. Up to 100 on most databases of your own, fewer of each type in the Cloud.
- **List Filter** is the search language: `WorkflowType = "OrderWorkflow" AND ExecutionStatus = "Failed"`. It also has `IN`, `BETWEEN`, `STARTS_WITH` and `ORDER BY`. The same filter can cancel or signal many at once.
- **Memo:** extra facts that are shown but not searchable.
- **Logs:** `workflow.logger` doesn’t repeat itself on replay. `print` does.
- **Metrics** come from your Workers, for Prometheus or OpenTelemetry, and from the Service.
- **Traces** through OpenTelemetry follow a request through all parts. **Context propagation** carries your own values along, such as a user id.
- **Principal attribution:** the History can say which person or key did something.

Docs: visibility, search-attribute, list-filter, dual-visibility, web-ui, evaluate/features/observability, develop/python/platform, develop/python/platform/observability, encyclopedia/context-propagation, principal-attribution, references/sdk-metrics, references/web-ui-configuration, references/web-ui-environment-variables

## Extending the SDK

- An **interceptor** is code around every call of the Client or Worker: for traces, checks or extra headers.
- A **plugin** packs interceptors, converters, Activities and settings into one thing that others add with a line. The integrations below are plugins.

Docs: encyclopedia/extensibility, encyclopedia/interceptors, encyclopedia/plugins, develop/plugins-guide, develop/python/workers/interceptors

## Testing

| Test | With |
|---|---|
| An Activity by itself | `ActivityEnvironment` |
| A whole Workflow, with time that jumps | `WorkflowEnvironment.start_time_skipping()`. Thirty days pass in a moment |
| A Workflow on a real local server | `WorkflowEnvironment.start_local()` |
| New code against old runs | `Replayer`, with Histories you downloaded |

Replace Activities with false ones that have the same name. Before going live, also test what happens when Workers die, the network breaks or a service is slow.

Docs: develop/python/best-practices, develop/python/best-practices/testing-suite, best-practices/pre-production-testing

## Nexus: between teams

A **Nexus** connection lets one team’s Workflow call another team’s service without knowing how it is made, even in another Namespace, region or cloud.

| Word | Meaning |
|---|---|
| Service | A list of operations that a team offers |
| Operation | One of them. It may answer at once or run a Workflow behind the scenes for days |
| Endpoint | The address, which leads to a Namespace and Task Queue |
| Registry | The list of all endpoints |

- The caller gets retries, time limits and a link to the other Workflow in the web page.
- An answer at once must come in less than 10 seconds. After 5 errors in a row the connection rests for 60 seconds, so it doesn’t make trouble worse.
- **NexGen** writes the code for both sides from one description, also between languages.
- **Standalone operations** (preview) can be called without a Workflow.
- In the same Namespace, a child Workflow or Activity is simpler.

Docs: nexus, nexus/how-nexus-works, nexus/services, nexus/operations, nexus/endpoints, nexus/registry, nexus/patterns, nexus/choosing-an-approach, nexus/error-handling, nexus/execution-debugging, nexus/metrics, nexus/security, nexus/nexgen, nexus/standalone-activity, nexus/standalone-operation-callbacks, nexus/temporal-operation-handler, standalone-nexus-operation, evaluate/features/nexus, develop/python/nexus, develop/python/nexus/quickstart, develop/python/nexus/feature-guide, develop/python/nexus/standalone-operations

## AI with Temporal

A model call is an Activity: it is slow, costs money, and sometimes fails. The Workflow is the agent’s loop. So a crash after ten paid calls doesn’t cost you those ten calls again.

### Plugins for Python

| For | Pages |
|---|---|
| Agent frameworks | [Claude Agent SDK](develop/python/integrations/claude-agent-sdk), [Deep Agents](develop/python/integrations/deepagents), [Google ADK](develop/python/integrations/google-adk), [LangGraph](develop/python/integrations/langgraph), [Microsoft Agent Framework](develop/python/integrations/microsoft-agent-framework), [OpenAI Agents SDK](develop/python/integrations/openai-agents), [Strands](develop/python/integrations/strands-agents) |
| Models | [Baseten](develop/python/integrations/baseten), [Fireworks AI](develop/python/integrations/fireworks-ai), [Google Gen AI](develop/python/integrations/google-genai), [OpenRouter](develop/python/integrations/openrouter), [Together AI](develop/python/integrations/together-ai) |
| Tools | [MCP](develop/python/integrations/mcp) |
| Watching and control | [Arize](develop/python/integrations/arize), [LangSmith](develop/python/integrations/langsmith), [NeMo Relay](develop/python/integrations/nemo-relay) |

Pydantic AI has its own Temporal support, described in its own docs: see [Pydantic AI + Temporal](#pydantic-temporal).

### Recipes worth knowing

| Recipe | Shows |
|---|---|
| [A first model call](ai/cookbook/hello-world-openai-responses-python) | Switch off the model library’s own retries, and let Temporal do them |
| [Many providers](ai/cookbook/hello-world-litellm-python) | The same with LiteLLM |
| [Typed answers](ai/cookbook/structured-output-openai-responses-python) | Pydantic models as results |
| [One tool call](ai/cookbook/tool-call-openai-python) | A tool as an Activity |
| [An agent loop with Claude](ai/cookbook/agentic-loop-tool-call-claude-python), [with OpenAI](ai/cookbook/agentic-loop-tool-call-openai-python) | The loop written by hand, with any tool |
| [Asking a person](ai/cookbook/human-in-the-loop-python) | Wait for a Signal, with a time limit |
| [Hard rules](ai/cookbook/guardrails-hard-rules-python) | Fixed rules that overrule the model |
| [Large data](ai/cookbook/claim-check-pattern-python) | Keep long conversations out of the History |
| [Waits the provider asks for](ai/cookbook/http-retry-enhancement-python) | Read `Retry-After` |
| [Research with several agents](ai/cookbook/basic-openai-python), [with Google ADK](ai/cookbook/multi-agent-adk-python) | Agents at the same time, then a summary |
| [A durable MCP server](ai/cookbook/hello-world-durable-mcp-server) | Tools that are Workflows |
| [OpenAI Agents](ai/cookbook/openai-agents-sdk-python), [Strands](ai/cookbook/strands-agents-python), [Vercel’s AI SDK](ai/cookbook/ai-sdk-by-vercel-typescript), [simulation](ai/cookbook/durable-simulation-agent-nvidia-python) | Ready-made plugins at work |

Four recorded talks show an [agent gateway](ai/featured/agent-gateway-nexus), an [MCP gateway with code mode](ai/featured/mcp-gateway-code-mode), [memory and state](ai/featured/memory-state-stripe) and [long-term memory](ai/featured/long-term-memory-agentcore).

Docs: ai, ai/cookbook, integrations, develop/python/integrations, guides/durable-agent-on-agentcore

## Design patterns

The docs have a catalogue of ready answers.

### Steps and parts

| Pattern | In one sentence |
|---|---|
| [Parallel execution](design-patterns/parallel-execution) | Start several Activities and wait for all, with a limit on how many at once |
| [Pick first](design-patterns/pick-first) | Take the quickest answer and cancel the rest |
| [Child Workflows](design-patterns/child-workflows) | Split a process into parts with their own History |

### Things that must fit together

| Pattern | In one sentence |
|---|---|
| [Saga](design-patterns/saga-pattern) | Each step has an undo step, run backwards if a later one fails |
| [Early return](design-patterns/early-return) | Answer the customer after the first part, finish the rest later |
| [Early return with Local Activities](design-patterns/early-return-local-activities) | The same, faster |

### Long lives

| Pattern | In one sentence |
|---|---|
| [Entity Workflow](design-patterns/entity-workflow) | One Workflow for each customer or cart, for as long as it exists |
| [Continue-As-New](design-patterns/continue-as-new) | Begin a new History before the old one is full |
| [Updatable timer](design-patterns/updatable-timer) | A deadline that can be moved |
| [Event accumulator](design-patterns/event-accumulator) | Collect events for a while, then handle them together |

### Messages and the outside

| Pattern | In one sentence |
|---|---|
| [Signal with start](design-patterns/signal-with-start) | Create the Workflow when its first message comes |
| [Request and response](design-patterns/request-response-via-updates) | An Update that checks, changes and answers |
| [Approval](design-patterns/approval) | Wait for a person |
| [Polling](design-patterns/polling) | Ask an outside service until it is ready |
| [Delayed callback](design-patterns/delayed-callback) | An outside system reports back by webhook |
| [Delayed start](design-patterns/delayed-start) | Create now, begin later |
| [Long-running Activity](design-patterns/long-running-activity) | Signs of life, and going on from the last position |

### Errors

| Pattern | In one sentence |
|---|---|
| [Fixed count](design-patterns/fixed-count-retries) | At most N tries, because each costs money |
| [Fixed time](design-patterns/fixed-wall-time-retries) | Try until a deadline |
| [Fast, then slow](design-patterns/fast-slow-retries) | A few quick tries, then a patient one every few minutes |
| [Delayed retry](design-patterns/delayed-retry) | Wait as long as the service asked |
| [Non-retryable errors](design-patterns/non-retryable-errors) | Stop at once if trying again can’t help |
| [Resumable Activity](design-patterns/resumable-activity) | Wait for a person to correct the input, then go on |
| [Alarm on retries](design-patterns/retry-metrics) | Count tries, so silent trouble is seen |

### Many records

| Pattern | In one sentence |
|---|---|
| [Batch iterator](design-patterns/batch-iterator) | One page for each run, then Continue-As-New |
| [Fan-out](design-patterns/fanout-child-workflows) | A child for each block of records |
| [Sliding window](design-patterns/sliding-window) | Always the same number of children at work |
| [MapReduce tree](design-patterns/mapreduce-tree) | Split again and again, as fast as possible |

### Speed, order and computers

| Pattern | In one sentence |
|---|---|
| [Local Activities](design-patterns/local-activities), [eager start](design-patterns/eager-workflow-start) | Save trips to the Service |
| [Rate limit](design-patterns/downstream-rate-limiting) | Protect a service with its own queue |
| [Priority](design-patterns/priority-task-queues), [fairness](design-patterns/fairness) | What goes first, and equal turns |
| [Worker-specific queue](design-patterns/worker-specific-taskqueue) | Keep steps on the same computer |
| [Dependency injection](design-patterns/activity-dependency-injection) | Open connections once, when the Worker starts |

### Longer guides

[A lock for shared things](guides/lock-shared-resources), [limits of outside services](guides/rate-limit-downstream-apis), [repair without restart](guides/recover-without-restart), [document approvals](guides/reliable-document-approvals), [special computers](guides/route-specialized-workloads), [staying on one Worker](guides/worker-execution-affinity), [more Cloud capacity for a while](guides/temporary-rate-limit-increases), [game sessions](guides/durable-gaming-sessions) and [loyalty points](guides/entity-pattern-loyalty-points).

Docs: design-patterns, guides, design-patterns/task-orchestration-patterns, design-patterns/distributed-transaction-patterns, design-patterns/entity-lifecycle-patterns, design-patterns/workflow-messaging-patterns, design-patterns/external-interaction-patterns, design-patterns/error-handling-patterns, design-patterns/batch-processing-patterns, design-patterns/performance-latency-patterns, design-patterns/qos-throughput-patterns, design-patterns/worker-configuration-patterns

## The command line

`temporal` talks to any Service. The groups:

| Group | For |
|---|---|
| `workflow` | Start, list, show, signal, query, update, cancel, terminate, reset, pause, trace |
| `activity` | Start a standalone one, complete, pause, reset, change |
| `schedule` | Create, change, start by hand, backfill, delete |
| `task-queue` | See who is asking for work, how much waits, set limits |
| `worker` | See Workers, and manage versions |
| `batch` | Look at and stop jobs on many Workflows |
| `nexus` | Work with operations and endpoints |
| `operator` | Namespaces, Search Attributes, the cluster |
| `server` | The small local server |
| `config`, `env` | Saved addresses and keys |
| `cloud` | Everything about a Temporal Cloud account |

Docs: cli, cli/setup-cli, cli/common-operations, cli/command-reference, cli/command-reference/workflow, cli/command-reference/activity, cli/command-reference/schedule, cli/command-reference/task-queue, cli/command-reference/worker, cli/command-reference/batch, cli/command-reference/nexus, cli/command-reference/operator, cli/command-reference/server, cli/command-reference/config, cli/command-reference/env, cli/command-reference/cloud, cli/cloud

## Inside the Temporal Service

Four services make up the server:

| Service | Job |
|---|---|
| Frontend | The door. Checks who calls, and limits how much |
| History | Keeps each Workflow’s state and timers, spread over **shards** |
| Matching | Brings Tasks and Workers together |
| Worker | The server’s own background work |

They need a database: PostgreSQL, MySQL or Cassandra, or SQLite for trying out. Searching uses the same SQL database or Elasticsearch. **The number of History shards can’t be changed later**, so choose with care: 512 suits many small production systems.

A **Namespace** is a closed room in a Service: its own ids, limits and how long finished Workflows are kept (**retention**). One for each application and stage is a good start. **Archival** can copy old Histories to a file store. Copying a Namespace to a second cluster gives you a **Global Namespace** that can switch over.

Docs: temporal-service, temporal-service/temporal-server, temporal-service/persistence, temporal-service/visibility, temporal-service/archival, temporal-service/configuration, temporal-service/multi-cluster-replication, global-namespace, namespaces, best-practices/managing-namespace, best-practices/multi-tenant-patterns

## Running the server yourself

- **Ways:** Docker Compose for trying, Helm charts on Kubernetes, the plain programs, or built into your own Go program. For small needs, one computer with a database is enough.
- **Before real use:** test under load, watch the four services and the database, set the shard count, and set limits for each Namespace.
- **Safety:** nothing is protected at first. Switch on TLS between all parts, and add who may do what with an authoriser and a claim mapper. Sign-in for the web page goes through your company’s provider.
- **Updates:** one minor version at a time, database first. Read the notes.
- **Searching:** PostgreSQL 12, MySQL 8, SQLite or Elasticsearch. You can write to two while moving.

Docs: production-deployment, self-hosted-guide, self-hosted-guide/deployment, self-hosted-guide/small-deployment, self-hosted-guide/embedded-server, self-hosted-guide/defaults, self-hosted-guide/production-checklist, self-hosted-guide/security, self-hosted-guide/monitoring, self-hosted-guide/namespaces, self-hosted-guide/archival, self-hosted-guide/multi-cluster-replication, self-hosted-guide/upgrade-server, self-hosted-guide/server-frontend-api-reference, self-hosted-guide/visibility, self-hosted-guide/visibility/postgresql, self-hosted-guide/visibility/mysql, self-hosted-guide/visibility/sqlite, self-hosted-guide/visibility/elasticsearch, self-hosted-guide/visibility/dual-visibility, self-hosted-guide/visibility/custom-search-attributes, self-hosted-guide/visibility/migrate, production-deployment/self-hosted-guide/nexus, references, references/service-configuration, references/dynamic-configuration, references/server-options, references/service-metrics, references/operation-list, references/api-reference, evaluate/features/cloud-vs-self-hosted-features

## Temporal Cloud

Temporal runs the Service, you still run the Workers. Your code never goes there.

### What it costs

You pay for **Actions** (starting a Workflow, each try of an Activity, a timer, a message, and so on), for data of running Workflows and for data of finished ones. The plan adds a base price:

| Plan | Price | For |
|---|---|---|
| Developer | No base price, 10 percent of use | Starting |
| Business | At least $500 a month, or 10 percent of use | Production |
| Enterprise, Mission Critical | By the year | Large companies |

To save: fewer and larger Activities, Local Activities for quick calls, no needless signs of life, and a short retention. Prices are from 23 December 2026, so check the page.

### What it can do

| Topic | In short |
|---|---|
| Capacity | On demand grows with your use. Provisioned is bought ahead |
| Safety | API keys or certificates (mTLS), private network links, only encrypted connections, checks that data really is encrypted |
| People | Roles for account, project and Namespace, own roles, groups, SAML and SCIM, service accounts for programs |
| High availability | A copy in another zone, region or cloud. Goal after a failure: back in 20 minutes, less than one minute of data lost |
| Watching | OpenMetrics for Datadog, Grafana and others, health of Workers, notes about problems, audit logs |
| Moving in | An automatic way that copies running Workflows, or by hand |
| Managing by code | Command line, Terraform, an API. `tcld` is the older tool |
| Taking data out | Finished Histories go to S3, Google Cloud Storage or Azure Blob Storage |

### Who may do what

People, groups and programs (service accounts) get one role for the account and one for each Namespace.

| Account role | May |
|---|---|
| Account Owner | Everything, also payments |
| Global Admin | Settings, people and all Namespaces |
| Developer | Make Namespaces, and manage their own |
| Finance Admin | Payments only |
| Read-Only | Look at settings |
| Metrics Read-Only | Read the numbers, for monitoring programs |

You can also build your own roles from single rights. SAML signs people in through your company, and SCIM creates and removes them automatically.

Docs: cloud/get-started/users-invite, cloud/manage-access/users, cloud/manage-access/roles-and-permissions, cloud/manage-access/permissions-reference, cloud/manage-access/custom-roles, cloud/manage-access/user-groups, cloud/manage-access/service-accounts, cloud/manage-access/saml, cloud/manage-access/scim

### When a whole region fails

A Namespace can have a **replica** in the same region, another region or another cloud. The data is copied a moment later. If the first place has trouble, Temporal switches to the other by itself, or you do it by hand. Workflows go on there, but your Workers must also be able to run and connect there. So plan for Workers in both places: one waiting, or both at work.

Docs: cloud/high-availability/enable, cloud/high-availability/architecture-patterns, cloud/high-availability/failovers, cloud/high-availability/failovers/manage, cloud/high-availability/ha-connectivity, cloud/high-availability/monitoring

### Connections, numbers, copies and Nexus

- **Private lines:** AWS PrivateLink, Azure Private Link and Google Private Service Connect keep the traffic off the public internet.
- **Numbers:** one OpenMetrics address gives the Service’s side. Your Workers give theirs through the SDK. You need both.
- **Copies of finished Histories** go to a store of yours, for reports or for rules that say how long to keep them.
- **Moving in:** first estimate the Actions, then choose. The automatic way also moves open Workflows. By hand, new ones start in the Cloud while old ones finish at home.
- **Nexus** in the Cloud works between Namespaces, regions and clouds of one account, with a list of callers that are allowed. Starting or cancelling an operation costs one Action.

Docs: cloud/connectivity/aws-connectivity, cloud/connectivity/azure-connectivity, cloud/connectivity/gcp-connectivity, cloud/connectivity/ip-addresses, cloud/metrics/openmetrics, cloud/metrics/openmetrics/metrics-integrations, cloud/metrics/openmetrics/metrics-reference, cloud/metrics/openmetrics/api-reference, cloud/metrics/openmetrics/faq, cloud/metrics/sdk-metrics-setup, cloud/export/aws-export-s3, cloud/export/gcp-export-gcs, cloud/export/azure-export-blob-storage, cloud/audit-logs-aws, cloud/audit-logs-gcp, cloud/migrate/estimate-actions, cloud/migrate/automated, cloud/migrate/manual, cloud/migrate/between-regions-or-cloud-providers, cloud/nexus/security, cloud/nexus/limits, cloud/nexus/pricing, cloud/nexus/latency-availability, cloud/nexus/observability

### All Cloud pages

Docs: cloud, evaluate/cloud, evaluate/cloud/security, evaluate/cloud/regions, evaluate/cloud/support, evaluate/cloud/limits, evaluate/cloud/actions, cloud/get-started, cloud/pricing, cloud/billing, cloud/billing-and-usage, cloud/billing-api, cloud/marketplace-billing, cloud/actions-usage, cloud/projects, cloud/namespaces, cloud/capacity-modes, cloud/api-keys, cloud/certificates, cloud/connectivity, cloud/payload-encryption-validation, cloud/manage-access, cloud/audit-logs, cloud/high-availability, cloud/rpo-rto, cloud/slo, cloud/monitor, cloud/service-health, cloud/worker-health, cloud/notifications, cloud/export, cloud/migrate, cloud/nexus, cloud/terraform-provider, cloud/tcld, cloud/deprecation-policy, best-practices/cost-optimization, best-practices/cost-governance, best-practices/managing-aps-limits, best-practices/cloud-access-control

## Safety and good habits

- Encrypt data with your own codec, use TLS, and give each program its own key with few rights.
- Keep Workflows small in data: ids, not whole files.
- Give every Activity a Start-To-Close limit, and every long one a Heartbeat limit.
- Put all outside effects in Activities, and make them safe to repeat.
- Set an alarm for work that waits too long and for Workflow Tasks that fail.
- Write names, owners and rules down in one place your teams can find.

Docs: security, best-practices, best-practices/security-controls, best-practices/knowledge-hub, ops

## When something goes wrong

| What you see | Look at |
|---|---|
| A Workflow stands still, no error | Is a Worker running, on the **same queue name**, in the same Namespace? |
| “Non-determinism” | The code changed under a running Workflow. Go back, or patch |
| “Potential deadlock” | Workflow code blocked for more than 2 seconds. Move the work into an Activity |
| “Deadline exceeded” | Network, wrong address, or a Service that has too much to do |
| “Failed reaching server” | Address, certificate, or an expired key |
| “Blob size limit” | Data over 2 MB. Send a ticket instead |
| Heartbeat time-outs | The Activity doesn’t report often enough, or it blocks the event loop |
| Work waits long in the queue | Too few Workers, or too few slots |
| A Schedule missed its time | Overlap policy, catch-up window, or a pause |
| The Workflow failed | Open the History, read the last failure and its cause |

Docs: troubleshooting, troubleshooting/execution-failures, troubleshooting/request-failures, troubleshooting/activity-heartbeat-timeouts, troubleshooting/deadline-exceeded-error, troubleshooting/last-connection-error, troubleshooting/performance-bottlenecks, troubleshooting/worker-capacity, troubleshooting/schedule-missed-actions, troubleshooting/serverless-workers, troubleshooting/serverless-workers/aws, troubleshooting/serverless-workers/cloud-run, troubleshooting/serverless-workers/modal

## How finished is a feature?

| Stage | Meaning |
|---|---|
| Pre-release | To try. It may change or go away |
| Public preview | Good to use with care. Small changes are possible |
| General availability | Finished and supported |

Look for the label at the top of each page in the docs. The [glossary](glossary) explains every word.

Docs: evaluate/product-release-stages, glossary

## Every official page

These are the pages of the Temporal docs that matter to a Python developer, on 23 December 2026: the general ones, all Python pages, the command line, the Cloud and running it yourself.

**Left out on purpose:** the guides for the other languages (Go, Java, TypeScript, .NET, PHP, Ruby and Rust) and the old command line `tctl`. The ideas on this page are the same in every language. Pages that only list commands, and pages marked “legacy”, are in the list but not explained above.

@index
