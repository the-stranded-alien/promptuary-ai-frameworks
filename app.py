"""A guided, story-first Streamlit course for agent orchestration patterns."""
import asyncio
import importlib
from pathlib import Path
from uuid import uuid4
import streamlit as st
from shared.models import ProcurementRequest, VendorRiskReport, finalize_report, route_report
from shared.tools import ResearchDeps, make_report, research_vendor

ROOT = Path(__file__).parent
st.set_page_config(page_title="Vendor Risk Field Guide", page_icon="◈", layout="wide")

st.markdown("""
<style>
:root { --ink:#142b35; --muted:#5b7078; --line:#dce6e6; --paper:#f5f8f6; --teal:#087e79; --mint:#e6f4ef; --gold:#f1bd66; }
.stApp { background:var(--paper); color:var(--ink); }
.block-container { max-width:1180px; padding-top:2.1rem; padding-bottom:4rem; }
[data-testid="stSidebar"] { background:#102832; }
[data-testid="stSidebar"] * { color:#e5f0ee; }
[data-testid="stSidebar"] [data-testid="stRadio"] label { font-size:.92rem; }
h1,h2,h3 { font-family:'Avenir Next',Inter,ui-sans-serif,system-ui,sans-serif !important; letter-spacing:-.035em; color:var(--ink); }
p,li,div { font-family:'Avenir Next',Inter,ui-sans-serif,system-ui,sans-serif; }
.mast { display:flex; align-items:center; justify-content:space-between; gap:1rem; padding:1.7rem 2rem; border-radius:20px; color:#f4fbf9; background:linear-gradient(115deg,#102832 2%,#164b50 68%,#247e76 120%); margin:0 0 1rem; box-shadow:0 16px 38px rgba(20,43,53,.12); }
.mast .eyebrow { color:#a9d7cf; font:500 .72rem ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:.13em; text-transform:uppercase; margin:0 0 .7rem; }
.mast h1 { color:#f4fbf9; font-size:clamp(2rem,4vw,3.15rem); line-height:1.04; margin:0; max-width:760px; }
.mast p { color:#d4e7e2; max-width:750px; line-height:1.6; margin:.75rem 0 0; font-size:1.02rem; }
.mast-mark { border:1px solid rgba(232,248,244,.35); background:rgba(255,255,255,.07); border-radius:50%; width:64px;height:64px;display:grid;place-items:center;font:500 1.1rem ui-monospace,SFMono-Regular,Menlo,monospace;color:#d9f2e8;flex:none; }
.kicker { color:var(--teal); font:500 .72rem ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:.12em; text-transform:uppercase; margin:.1rem 0 .4rem; }
.lede { color:var(--muted); font-size:1.08rem; line-height:1.65; max-width:900px; }
.note { border-left:3px solid var(--teal); background:#eaf4f1; padding:.9rem 1.1rem; border-radius:0 12px 12px 0; color:#29464a; }
.tiny { color:var(--muted); font-size:.86rem; }
code, pre { font-family:ui-monospace,SFMono-Regular,Menlo,monospace !important; }
[data-testid="stMetric"] { background:#fff; border:1px solid var(--line); padding:1rem 1.1rem; border-radius:14px; }
[data-testid="stVerticalBlockBorderWrapper"] { border-color:var(--line); background:rgba(255,255,255,.75); border-radius:16px; }
div.stButton > button { border-radius:10px; font-weight:650; }
div[data-testid="stSegmentedControl"] { margin:.8rem 0 1.25rem; }
</style>
""", unsafe_allow_html=True)

with st.sidebar:
    st.markdown("### ◈ FIELD GUIDE")
    st.caption("Vendor risk · agent orchestration")
    st.divider()
    page = st.radio("Course route", [
        "The toolkits", "Agent harness lab", "The four patterns", "The case", "01 · Agent", "02 · Graph", "03 · Durable workflow",
        "04 · Three layers", "Compare", "Break-it labs", "Try the pipeline",
    ], label_visibility="collapsed")
    st.divider()
    st.caption("Same vendor. Same evidence. Same policy. Each chapter changes who owns the process state.")

def mast(title: str, subtitle: str, chapter: str):
    st.markdown(f'''<header class="mast"><div><div class="eyebrow">Procurement systems lab · {chapter}</div><h1>{title}</h1><p>{subtitle}</p></div><div class="mast-mark">AI<br/>/ 04</div></header>''', unsafe_allow_html=True)

def section(label: str, title: str, body: str | None = None):
    st.markdown(f'<div class="kicker">{label}</div>', unsafe_allow_html=True)
    st.subheader(title)
    if body:
        st.markdown(f'<p class="lede">{body}</p>', unsafe_allow_html=True)

def code_expander(path: str, label: str = "Open the implementation"):
    with st.expander(label):
        st.code((ROOT / path).read_text(), language="python", line_numbers=True)

def ownership_diagram(stage: str):
    specs = {
        "agent": ("Caller / Python", "Pydantic AI Agent", "Typed tools", "Report + route"),
        "graph": ("LangGraph StateGraph", "Pydantic AI Agent", "Typed tools", "Checkpoint + resume"),
        "temporal": ("Temporal Workflow", "Pydantic AI + TemporalDurability", "Temporal Activities", "Signal + replay"),
        "all": ("Temporal Workflow", "LangGraph Activity → graph → Pydantic AI", "Agent tools + graph checkpoints", "Signal resumes same thread"),
    }
    outer, inner, tools, state = specs[stage]
    st.graphviz_chart(f'''digraph G {{
      graph [rankdir=LR, bgcolor="transparent", pad="0.24", nodesep="0.34", ranksep="0.48"];
      node [shape=box, style="rounded,filled", color="#b8cece", fillcolor="#ffffff", fontname="Helvetica", fontsize=11, margin="0.18,0.12"];
      edge [color="#64878a", penwidth=1.4, arrowsize=.7];
      A [label="{outer}", fillcolor="#dff0eb", color="#68a89c"];
      B [label="{inner}", fillcolor="#fff1d9", color="#dfb769"];
      C [label="{tools}", fillcolor="#edf3f5"];
      D [label="{state}", fillcolor="#eaf0fa", color="#a8b7d5"];
      A -> B -> C;
      B -> D [label=" result / progress", fontname="Helvetica", fontsize=9];
    }}''', use_container_width=True)

if page == "The toolkits":
    mast("Meet the tools before the story.", "Two choices for building an agent. One lower-level graph runtime. One durable execution service.", "THE CAST")
    p, lc = st.columns(2, gap="medium")
    with p, st.container(border=True):
        st.markdown("### Pydantic AI")
        st.markdown("**A typed agent SDK**")
        st.write("Build one agent from a model, instructions, tools, dependencies, and output types.")
        st.caption("Owns one agent run and its typed I/O.")
    with lc, st.container(border=True):
        st.markdown("### LangChain")
        st.markdown("**A configurable agent harness**")
        st.write("`create_agent` combines a model, tools, prompt, and optional middleware into a tool-calling loop.")
        st.caption("Higher-level agent API; current agents are built on LangGraph.")
    g, t = st.columns(2, gap="medium")
    with g, st.container(border=True):
        st.markdown("### LangGraph")
        st.markdown("**A lower-level graph runtime**")
        st.write("Model custom processes with nodes, edges, shared state, checkpoints, and interrupts.")
        st.caption("Use it for custom topology beyond a standard agent loop.")
    with t, st.container(border=True):
        st.markdown("### Temporal")
        st.markdown("**A durable execution platform**")
        st.write("Workflows coordinate; Activities perform I/O. Event History supports replay, while Signals and timers support long waits.")
        st.caption("Owns case lifetime and durable task execution.")
    st.markdown("### How the parts relate")
    st.graphviz_chart('''digraph G {
      graph [rankdir=TB, bgcolor="transparent", pad="0.2", nodesep="0.32", ranksep="0.42"];
      node [shape=box, style="rounded,filled", fontname="Helvetica", fontsize=11, color="#b8cece", margin="0.2,0.13"];
      edge [color="#64878a", penwidth=1.4, arrowsize=.7];
      CASE [label="Your application / business case", fillcolor="#dff0eb"];
      PA [label="Pydantic AI Agent\\nagent-harness option", fillcolor="#fff1d9", color="#dfb769"];
      LC [label="LangChain create_agent\\nagent-harness option", fillcolor="#fff1d9", color="#dfb769"];
      LG [label="LangGraph StateGraph\\ncustom process topology", fillcolor="#e5f3ed", color="#68a89c"];
      TE [label="Temporal Workflow\\ndurable lifetime", fillcolor="#e1edf7", color="#88a9c0"];
      CASE -> PA [label="research run"];
      CASE -> LC [label="research run"];
      LG -> PA [label="agent node"];
      LG -> LC [label="agent subgraph"];
      TE -> PA [label="native Pydantic durability"];
      TE -> LG [label="Activity wraps graph"];
    }''', use_container_width=True)
    st.markdown('<div class="note"><b>Keep the nouns separate:</b> Pydantic AI and LangChain are usually alternative agent harnesses. LangGraph is the lower-level graph runtime; Temporal owns durable execution over time. A LangChain agent can sit inside a custom LangGraph. In this course, the four patterns use Pydantic AI so the typed researcher stays constant.</div>', unsafe_allow_html=True)

elif page == "Agent harness lab":
    mast("Two ways to build the researcher.", "Run the same evidence case through Pydantic AI and LangChain's agent harness, side by side, without an API key.", "MINI LAB")
    st.write("Both examples expose an evidence lookup tool and call a scripted local model. The comparison is about the harness and result boundary, not model quality.")
    st.markdown("### Your challenge")
    st.markdown("Before running it, predict: which framework gives you a Pydantic-typed `VendorRiskReport` directly from the agent result, and which returns an agent state/message history unless you configure structured output?")
    run_compare = st.button("Run both researchers", type="primary")
    if run_compare:
        with st.spinner("The scripted models are calling the mock evidence services..."):
            from examples.langchain_agent import run as run_langchain
            langchain_state, langchain_report = run_langchain(
                "Amber Identity", 2_400_000,
                contract_months=36, data_sensitivity="sensitive", criticality="mission_critical",
            )
            pydantic_report = asyncio.run(research_vendor(
                "Amber Identity", 2_400_000,
                ResearchDeps(case_id="harness-comparison"),
                contract_months=36, data_sensitivity="sensitive", criticality="mission_critical",
            ))
        left, right = st.columns(2, gap="medium")
        with left, st.container(border=True):
            st.markdown("#### LangChain `create_agent`")
            st.metric("Messages in agent state", len(langchain_state["messages"]))
            st.caption("The tool loop is represented as message state. This local exercise validates the shared domain report after the agent returns.")
            st.json(langchain_report.model_dump(mode="json"))
        with right, st.container(border=True):
            st.markdown("#### Pydantic AI `Agent`")
            st.metric("Validated evidence areas", len(pydantic_report.evidence))
            st.caption("The agent's `output_type` is the domain report, so the run result exposes the validated report directly.")
            st.json(pydantic_report.model_dump(mode="json"))
        st.success("Both paths inspected the same five evidence lanes. The orchestration patterns that follow keep Pydantic AI as the shared agent so only the outer process owner changes.")
    with st.expander("Compare the APIs"):
        st.code((ROOT / "examples/langchain_agent.py").read_text(), language="python", line_numbers=True)
        st.markdown("LangChain can also configure a `response_format` and return `structured_response`; the lab keeps its script simple to focus on the different run envelopes. Read the [LangChain agent docs](https://docs.langchain.com/oss/python/langchain/agents) and [Pydantic AI output docs](https://pydantic.dev/docs/ai/core-concepts/output/).")

elif page == "The case":
    mast("A vendor case that outlives its worker", "A procurement decision starts as research, then grows into a process that must route evidence, pause for people, and recover after failures.", "THE STORY")
    section("01 · The business pressure", "A six-week deadline. A three-year commitment.", "Your company is replacing its identity platform. The proposed cloud vendor will connect to HR and finance, handle employee data, and sit on the login path for thousands of people. The contract is $2.4 million over three years. Procurement needs a defensible decision before rollout.")
    a, b, c = st.columns(3)
    with a, st.container(border=True):
        st.markdown("#### The evidence")
        st.write("Finance checks liquidity and debt. Compliance checks ownership, sanctions, tax status, and certifications. Security checks controls, incidents, and cyber insurance. Privacy checks regions, subprocessors, and the data agreement.")
    with b, st.container(border=True):
        st.markdown("#### The people")
        st.write("Procurement gathers the case. Security, privacy, finance, and legal review different parts. A business approver accepts or declines the remaining risk and may require controls.")
    with c, st.container(border=True):
        st.markdown("#### The trouble")
        st.write("Evidence arrives at different times. A vendor API times out. A reviewer takes days. A worker restarts mid-run. The case still needs one state, one decision, and a clear audit trail.")
    st.markdown("### The learning question")
    st.markdown('<div class="note"><b>Who should remember what?</b> The agent must remember the research conversation long enough to return a typed report. The graph may need to remember which branch and evidence node is next. The business case may need to survive a week-long human wait and a worker crash.</div>', unsafe_allow_html=True)
    st.markdown("### Follow the story")
    st.markdown("**Next: meet the toolkits →** Pydantic AI runs the researcher. LangGraph draws the inner process. Temporal keeps the case alive. Then we combine them without making their responsibilities overlap.")
    st.download_button("Get the complete story guide", (ROOT / "docs/architecture-story.md").read_text(), "architecture-story.md", "text/markdown")

elif page == "The four patterns":
    mast("Three toolkits. Four patterns.", "They solve different problems. The architecture gets clearer when each framework has one job and one state boundary.", "THE TOOLKITS")
    st.markdown("The components stay the same; each pattern changes which layer owns the next step and where progress is saved.")
    st.markdown("### Four patterns in one view")
    st.graphviz_chart('''digraph G {
      graph [rankdir=TB, bgcolor="transparent", pad="0.2", nodesep="0.28", ranksep="0.4"];
      node [shape=box, style="rounded,filled", fontname="Helvetica", fontsize=11, color="#b8cece", margin="0.18,0.1"];
      edge [color="#64878a", arrowsize=.7];
      S1 [label="01 · Pydantic AI\nAgent inside ordinary Python", fillcolor="#fff1d9"];
      S2 [label="02 · LangGraph + Pydantic AI\nGraph owns process; agent researches", fillcolor="#e5f3ed"];
      S3 [label="03 · Temporal + Pydantic AI\nTemporal owns lifetime; durable agent ops", fillcolor="#e1edf7"];
      S4 [label="04 · Temporal + LangGraph + Pydantic AI\nDurable outer case; checkpointed inner graph; typed agent", fillcolor="#e9e7f7"];
      S1 -> S2 -> S3 -> S4 [style=invis];
    }''', use_container_width=True)
    st.markdown("#### The combinations")
    st.markdown("- **LangGraph + Pydantic AI:** use a graph to coordinate a process, with an agent as one typed research step.\n- **Temporal + Pydantic AI:** use Temporal to keep a case durable while the agent's model/tool work runs through the current `TemporalDurability` integration.\n- **Temporal + LangGraph:** a valid pair when a durable outer process needs an inner graph but no agent. It is not one of this curriculum's four stages.\n- **All three:** add LangGraph only when graph-level state and routing are valuable inside the long-lived Temporal case.")

elif page.startswith("01"):
    mast("One researcher. One process.", "Pydantic AI makes the tool and report boundary clear; ordinary Python still owns every business step around the agent.", "PATTERN 01 / 04")
    st.markdown("### The request moves through a simple call")
    ownership_diagram("agent")
    l, r = st.columns([1, 1], gap="large")
    with l:
        st.markdown("#### What Pydantic AI owns")
        st.markdown("`Agent` configures the research worker. `deps_type` and `RunContext` pass services explicitly. `@agent.tool` exposes the registry lookup. `output_type=VendorRiskReport` validates the answer before business code consumes it.")
    with r:
        st.markdown("#### What Python still owns")
        st.markdown("The async function decides whether to retry a timeout, applies the risk thresholds, and decides what to return. The approval pause is only a string/result in process memory. No process history is saved.")
    st.markdown('<div class="note"><b>Use this pattern</b> for short-lived agent work when losing the run on a process restart is acceptable or when another system already provides persistence.</div>', unsafe_allow_html=True)
    code_expander("01_pydantic_ai_only/workflow.py")

elif page.startswith("02"):
    mast("Give the process a map and a notebook.", "LangGraph makes the steps and routes visible. Pydantic AI stays inside the research node and returns the same typed report.", "PATTERN 02 / 04")
    ownership_diagram("graph")
    st.markdown("### Amber's case, step by step")
    steps = [
        ("01", "Research", "Pydantic AI calls the mock registry and validates `VendorRiskReport`. The node writes that report into graph state."),
        ("02", "Route", "A conditional edge reads the risk score. Score 54 selects the human-review branch."),
        ("03", "Pause", "LangGraph's `interrupt()` returns a review payload and the SQLite checkpointer saves state under the case `thread_id`."),
        ("04", "Resume", "After restart, `Command(resume=True)` on that same thread supplies the answer. The graph continues from the pause."),
    ]
    for num, title, copy in steps:
        with st.container(border=True):
            x, y = st.columns([.12, .88]); x.markdown(f"### {num}"); y.markdown(f"**{title}**  \n{copy}")
    st.info("A completed node is checkpointed. A node that fails before its result is saved can run again. The checkpointer stores graph state; it does not make external writes exactly-once.")
    code_expander("02_langgraph_plus_pydantic_ai/workflow.py")

elif page.startswith("03"):
    mast("Keep the case alive after the worker stops.", "Temporal owns the durable process. Pydantic AI still owns the agent, with model and tool work routed through Temporal Activities.", "PATTERN 03 / 04")
    ownership_diagram("temporal")
    st.markdown("### Separate coordination from outside-world work")
    l, r = st.columns(2, gap="large")
    with l, st.container(border=True):
        st.markdown("#### Temporal Workflow")
        st.write("Deterministic coordination: call the agent, inspect its report, route the case, and wait for a reviewer Signal. Temporal records commands and outcomes so replay rebuilds the Workflow state.")
    with r, st.container(border=True):
        st.markdown("#### Activities and Pydantic AI")
        st.write("The current Pydantic AI `TemporalDurability` capability moves model requests and tool calls into Activities. `PydanticAIWorkflow` declares the agent and `PydanticAIPlugin` registers its durable operations with the Worker.")
    st.markdown("### What the crash looks like")
    st.write("When research completes, Temporal records its Activity result. If the Worker then exits while Amber waits, no process needs to sit idle. A later Worker replays the Workflow and reaches the same wait. A reviewer sends a Signal; the case continues. If the tool Activity itself fails before completion, its Activity retry policy can run it again.")
    st.warning("Workflow replay requires deterministic Workflow code. Keep network calls and other unrecorded I/O in Activities. Activity retries can repeat an external side effect, so use idempotency keys for writes.")
    st.code("./start  # service + workers + UI\npython -m 03_temporal_plus_pydantic_ai.start\npython -m 03_temporal_plus_pydantic_ai.approve WORKFLOW_ID yes", language="bash")
    code_expander("orchestration/temporal_agent_workflow.py")

elif page.startswith("04"):
    mast("Durable outside. Graph-shaped inside.", "Temporal keeps the case alive. LangGraph manages the inner review path. Pydantic AI performs typed research in a graph node.", "PATTERN 04 / 04")
    ownership_diagram("all")
    st.markdown("### Follow the pause across the boundary")
    st.markdown("**Temporal Workflow** schedules the graph Activity → **LangGraph** runs research and routes Amber → **Pydantic AI** returns a typed report → LangGraph interrupts and saves its graph state → the Activity returns a pause result → Temporal waits for the reviewer Signal → Temporal schedules the Activity again with the same graph thread ID → LangGraph resumes its saved review node.")
    st.markdown("### Three jobs, two state stores")
    a, b, c = st.columns(3)
    with a, st.container(border=True):
        st.markdown("#### Temporal")
        st.write("Durable case identity, Activity retry, Signal wait, and replayable outer coordination.")
    with b, st.container(border=True):
        st.markdown("#### LangGraph")
        st.write("Internal node/edge plan, report state, routing, and graph checkpoint/resume.")
    with c, st.container(border=True):
        st.markdown("#### Pydantic AI")
        st.write("Research agent, typed tool inputs, dependency injection, and validated report.")
    st.markdown("**Important implementation choice:** here Temporal retries the whole graph Activity, and LangGraph checkpoints its internal steps. The Pydantic AI agent runs inside that Activity; it is not separately wrapped by `TemporalDurability`. Stage 3 teaches the native Pydantic AI-to-Temporal Activity integration. Use one clear recovery boundary per operation unless you have a deliberate reason to nest them.")
    st.error("This is useful when the outer case must be durable and the inner graph is complex enough to inspect or evolve separately. For three simple risk branches, this is usually more operational weight than the business needs.")
    code_expander("orchestration/temporal_graph_workflow.py")

elif page == "Compare":
    mast("Choose the owner before choosing the framework.", "The key question is not which framework is best. It is which part of the system needs typed agent behavior, graph state, or durable lifetime.", "DESIGN REVIEW")
    st.dataframe([
        {"Pattern": "01 · Pydantic AI", "Owns": "Agent loop + typed answer", "Persistence": "Memory only", "Human pause": "Caller result", "Retry unit": "Python function/run", "Operational load": "Low"},
        {"Pattern": "02 · LangGraph + Pydantic AI", "Owns": "Graph process + agent node", "Persistence": "SQLite graph checkpoint", "Human pause": "interrupt + resume", "Retry unit": "Incomplete node", "Operational load": "Medium"},
        {"Pattern": "03 · Temporal + Pydantic AI", "Owns": "Durable case + agent Activities", "Persistence": "Temporal Event History", "Human pause": "Signal + wait", "Retry unit": "Activity", "Operational load": "Medium-high"},
        {"Pattern": "04 · All three", "Owns": "Temporal outside; graph inside; agent in node", "Persistence": "Event History + graph checkpoint", "Human pause": "Signal resumes graph thread", "Retry unit": "Activity, with graph resume", "Operational load": "High"},
    ], hide_index=True, use_container_width=True)
    st.markdown("### What to ask in design review")
    st.markdown("1. Is the hard part the agent's research and output contract? Use Pydantic AI.\n2. Is the hard part a growing set of named steps, branches, and graph-level state? Add LangGraph.\n3. Must the case survive worker replacement, wait days, or retry independently? Add Temporal.\n4. Would one of those answers already cover the need? Avoid another orchestrator unless it contributes a distinct capability.")
    st.caption("Temporal Activities can retry from their beginning. Completed graph nodes can remain checkpointed. Idempotency is still required for external side effects that may have succeeded before a crash.")

elif page == "Break-it labs":
    mast("Learn the boundary by breaking it.", "Each lab removes one process, injects one failure, or delays one human response. Observe exactly what is saved and what runs again.", "HANDS-ON LABS")
    labs = [
        ("01", "Lose the process memory", "Run Amber and reach the in-memory pause. Kill Python. Restart. The local report is gone because no framework persisted the business process. Enable the one-time registry timeout and watch the explicit Python retry."),
        ("02", "Restart with a graph checkpoint", "Run the graph case with thread `lab-amber`. Stop the process after the interrupt. In a fresh process resume that same thread with `approve=True`. Confirm that the saved report is reused. Then inject a research-node failure and observe the incomplete node run again."),
        ("03", "Replace the Temporal Worker", "Start a Temporal case, then stop the Worker while the case waits for approval. Start the Worker again against the same service and send the Signal. Add a three-day workflow timer: the case remains durable without holding a Worker thread."),
        ("04", "Crash the graph Activity", "Stop the Stage 4 Worker during graph execution. Temporal may retry the Activity; LangGraph can restore completed nodes using the stable thread ID. Check that graph code has no Temporal Signal, timer, or Workflow API call."),
    ]
    for num, title, body in labs:
        with st.container(border=True):
            a, b = st.columns([.1, .9]); a.markdown(f"### {num}"); b.markdown(f"#### {title}\n{body}")

else:
    mast("The same report. Three possible routes.", "Explore the stable mock case and see the exact business contract shared by every architecture.", "PLAYGROUND")
    left, right = st.columns([.9, 1.1], gap="large")
    with left, st.container(border=True):
        st.markdown("### Case intake")
        vendor = st.text_input("Vendor", "Amber Works")
        amount = st.number_input("Procurement amount (USD)", min_value=1_000, value=125_000, step=5_000)
        fail = st.toggle("Show the injected timeout lab note")
        go = st.button("Run the mock review", type="primary", use_container_width=True)
    with right, st.container(border=True):
        st.markdown("### Shared policy")
        st.markdown("| Score | Route | Result |\n|---:|---|---|\n| `< 30` | Auto-approve | Onboarding summary |\n| `30–75` | Human review | Pause for decision |\n| `> 75` | Reject | Draft rejection notice |")
        st.caption("Northstar: 18 · Amber: 54 · Redwood: 88")
    if go:
        data = lookup_company(vendor)
        report = VendorRiskReport(vendor_name=vendor, request_amount=int(amount), company_summary=data["company_summary"], financial_health=data["financial_health"], risk_score=data["risk_score"], flags=data["flags"], sources=["Mock registry", "Mock financial bureau"])
        st.session_state.vendor_report = report
        st.session_state.vendor_decision = route_report(report)
        if fail:
            st.info("This switch adds a teaching note only. The module labs inject the timeout into the tool call so each framework's retry behavior can be observed.")
    if "vendor_report" in st.session_state:
        report = st.session_state.vendor_report
        decision = st.session_state.vendor_decision
        st.markdown("### Case result")
        x, y, z = st.columns(3)
        x.metric("Risk", f"{report.risk_score} / 100")
        y.metric("Decision path", decision.value.replace("_", " ").title())
        z.metric("Request", f"${report.request_amount:,}")
        with st.container(border=True):
            st.markdown(f"**{report.vendor_name}**  ·  {report.company_summary}")
            st.write(f"Financial health: {report.financial_health}")
            st.write("Flags: " + (", ".join(report.flags) if report.flags else "none"))
            with st.expander("View typed report payload"):
                st.json(report.model_dump())
        if decision.value == "human_review":
            st.warning("Human review is required. In the architecture lessons, compare an in-memory pause, a graph interrupt, and a Temporal Signal.")
            a, b = st.columns(2)
            if a.button("Approve this case", type="primary"): st.success("Approved. Onboarding summary is ready.")
            if b.button("Decline this case"): st.error("Reviewer declined onboarding.")
        elif decision.value == "auto_approve":
            st.success("Auto-approved. Onboarding summary is ready.")
        else:
            st.error("Automatically rejected. A rejection notice is ready to draft.")
