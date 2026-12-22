// <agency-demo arch="temporal"> runs one real case and shows what the frameworks are doing.
import { api, backend, esc, live, NAMES, put, python } from "./util.js";
import { drawScene, lightScene } from "./scene.js";

const SWITCHES = {
  bad_form: ["The model fills in the form wrongly", "It writes “very” where a number belongs"],
  runaway: ["The model gets stuck in a loop", "It keeps calling the same tool"],
  flaky_registry: ["The dragon registry times out once", "A tool raises an error"],
  crash_after_shipping: ["Power cut right after shipping", "The process kills itself before it can report success"],
  idempotent_shipping: ["Ship with an idempotency key", "The same case can only ship once"],
  phone_in_same_node: ["Phone the boss in the same node as interrupt()", "Watch the phone call happen twice"],
  fine_grained: ["Design B: agent runs in the Workflow", "Off is design A: the whole agent is one Activity"],
};
const RULES = {
  call_limit: ["ModelCallLimitMiddleware", "Stop after 6 model calls"],
  tool_retry: ["ToolRetryMiddleware", "Try a failed tool again"],
  redact_email: ["PIIMiddleware", "Hide email addresses from the model"],
};
let nth = 0;

class AgencyDemo extends HTMLElement {
  connectedCallback() {
    this.n = ++nth;
    this.archs = (this.getAttribute("archs") || this.getAttribute("arch")).split(" ").map((id) => live.course.architectures.find((a) => a.id === id));
    this.arch = this.archs[0];
    this.switches = (this.getAttribute("switches") || "").split(" ").filter(Boolean);
    this.rules = (this.getAttribute("rules") || "").split(" ").filter(Boolean);
    this.on = (this.getAttribute("on") || "idempotent_shipping").split(" ");
    this.who = this.getAttribute("applicant") || "greta";
    this.build();
    this.officeChanged = () => this.paint();
    addEventListener("agency-live", this.officeChanged);
  }

  disconnectedCallback() {
    this.stream?.close();
    removeEventListener("agency-live", this.officeChanged);
  }

  build() {
    const id = (s) => `d${this.n}-${s}`;
    const people = live.course.applicants.map((a) => `
      <label><input type="radio" name="${id("who")}" value="${a.id}" ${a.id === this.who ? "checked" : ""}>
      <b>${esc(a.name)}</b>${esc(a.pitch)}</label>`).join("") + (this.hasAttribute("custom") ? `
      <label><input type="radio" name="${id("who")}" value="custom"><b>Someone new</b>Write your own application.</label>` : "");
    const box = (group, name, [title, hint]) => `
      <label><input type="checkbox" data-${group}="${name}" ${this.on.includes(name) ? "checked" : ""}><span>${esc(title)}<small>${esc(hint)}</small></span></label>`;

    this.innerHTML = `
      <div class="sky">${drawScene(this.who)}</div>
      <div class="say" role="status"><p></p><div class="reply"></div></div>
      <div class="controls">
        ${this.archs.length > 1 ? `<p class="pick-row"><label for="${id("arch")}"><b>Build the office with</b></label>
          <select id="${id("arch")}" class="pick">${this.archs.map((a) => `<option value="${a.id}">${esc(a.title)}</option>`).join("")}</select></p>` : ""}
        <fieldset class="people"><legend>Who is applying?</legend>${people}</fieldset>
        <div class="custom" hidden>
          <label>Name<input id="${id("name")}" value="Pip Underhill" maxlength="40"></label>
          <label>Home<input id="${id("home")}" value="A lighthouse" maxlength="60"></label>
          <label>Fire safety, 0 to 10<input id="${id("fire")}" type="number" min="0" max="10" value="7"></label>
          <label>Dragon experience, 0 to 10<input id="${id("exp")}" type="number" min="0" max="10" value="5"></label>
          <label>Dragons lost before<input id="${id("lost")}" type="number" min="0" max="99" value="0"></label>
          <label class="tick"><input id="${id("unclear")}" type="checkbox">Home is hard to judge at first</label>
        </div>
        ${this.switches.length ? `<fieldset class="switches"><legend>What goes wrong today?</legend>${this.switches.map((s) => box("switch", s, SWITCHES[s])).join("")}</fieldset>` : ""}
        ${this.rules.length ? `<fieldset class="switches"><legend>Add rules</legend>${this.rules.map((s) => box("rule", s, RULES[s])).join("")}</fieldset>` : ""}
        <div class="actions"><button class="main start">Open the case</button><button class="power"></button></div>
      </div>
      <p class="toast" role="alert" hidden></p>
      <div class="result"></div>
      <div class="panels">
        <section><h2 class="small">What happened</h2><ol class="log" tabindex="0" aria-label="Log of the case"></ol></section>
        <section><h2 class="small">If the power went out right now</h2><div class="saved"></div>
          <h2 class="small more">Work done</h2><ul class="tally"></ul></section>
      </div>
      <div class="tabbed"><div class="tabs" role="tablist" aria-label="Details"></div><div class="tab" role="tabpanel" aria-label="Details"></div></div>`;

    this.$ = (s) => this.querySelector(s);
    this.querySelectorAll(".people input").forEach((input) => input.addEventListener("change", () => {
      this.who = input.value;
      this.$(".custom").hidden = input.value !== "custom";
      this.reset();
    }));
    this.$(".pick")?.addEventListener("change", (e) => {
      this.arch = this.archs.find((a) => a.id === e.target.value);
      this.tab = null;
      this.reset();
    });
    this.$(".start").addEventListener("click", () => this.attempt(() => this.start()));
    this.$(".power").addEventListener("click", () => this.attempt(() => api(`office/${live.office?.alive ? "off" : "on"}`, {})));
    this.$(".reply").addEventListener("click", (e) => {
      const act = e.target.closest("button")?.dataset;
      if (act?.boss) this.attempt(() => api(`cases/${this.caseId}/decision`, { approved: act.boss === "yes" }));
      if ("reopen" in (act || {})) this.attempt(() => api(`cases/${this.caseId}/reopen`, {}));
      if ("on" in (act || {})) this.attempt(() => api("office/on", {}));
    });
    this.$(".tabs").addEventListener("keydown", (e) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key], all = [...this.$(".tabs").children];
      if (!by) return;
      this.tab = all[(all.findIndex((b) => b.dataset.tab === this.tab) + by + all.length) % all.length].dataset.tab;
      this.paint();
      this.$(`[data-tab="${this.tab}"]`).focus();
    });
    this.$(".tabs").addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (button) { this.tab = button.dataset.tab; this.paint(); }
    });
    this.$(".tab").addEventListener("click", (e) => {
      const back = e.target.closest("[data-rewind]");
      if (back) this.attempt(() => api(`cases/${this.caseId}/rewind`, { checkpoint_id: back.dataset.rewind }));
    });
    this.paint();
  }

  async attempt(action) {
    const toast = this.$(".toast");
    toast.hidden = true;
    try { await action(); } catch (error) { toast.textContent = error.message; toast.hidden = false; }
  }

  reset() {
    this.stream?.close();
    this.view = this.caseId = null;
    this.$(".sky").innerHTML = drawScene(this.who);
    this.paint();
  }

  async start() {
    this.reset();
    const settings = { middleware: [], idempotent_shipping: this.on.includes("idempotent_shipping") };
    this.querySelectorAll("[data-switch]").forEach((b) => (settings[b.dataset.switch] = b.checked));
    this.querySelectorAll("[data-rule]:checked").forEach((b) => settings.middleware.push(b.dataset.rule));
    const body = { arch: this.arch.id, applicant: this.who, settings };
    if (this.who === "custom") {
      const v = (s) => document.getElementById(`d${this.n}-${s}`);
      const num = (s, max) => Math.max(0, Math.min(max, Math.round(+v(s).value) || 0));
      const name = v("name").value.trim() || "Someone new";
      body.custom = {
        id: "custom", name, email: "new@applicant.example", pitch: "I would simply like a dragon.", home: v("home").value.trim() || "Unknown",
        fire_safety: num("fire", 10), experience: num("exp", 10), missing_dragons: num("lost", 99), home_is_unclear: v("unclear").checked,
      };
    }
    this.caseId = (await api("cases", body)).id;
    this.stream = new EventSource(`${backend.base}/api/cases/${this.caseId}/live`);
    this.stream.onmessage = (e) => { this.view = JSON.parse(e.data); live.office = this.view.office; this.paint(); };
  }

  paint() {
    const { view, arch } = this;
    const on = live.office?.alive ?? true;
    lightScene(this.$(".sky"), arch, view, live.office);
    const power = this.$(".power");
    power.textContent = on ? "Cut the power" : "Turn the power back on";
    this.$(".start").disabled = !on || !backend.connected;
    power.disabled = !backend.connected;
    this.$(".start").textContent = view ? "Open a new case" : "Open the case";
    this.say(on);
    this.paintLog();
    this.paintSaved();
    this.paintResult();
    this.paintTabs();
  }

  say(on) {
    const { view, arch } = this, status = view?.case.status, name = view?.case.body.applicant.name;
    let text = `This office runs on ${arch.frameworks.length ? arch.frameworks.map((f) => NAMES[f]).join(", ") : "plain Python"}. Pick an applicant and open a case.`, reply = "";
    if (!backend.connected) {
      text = view ? "The backend is gone, so this case has stopped updating." : "No backend connected, so this office is closed. You can still read how it works, and its code below.";
      reply = `<button data-connect class="main">Connect a backend</button>`;
    } else if (!on && !view) text = "The office is dark. Turn the power back on first.";
    else if (status === "waiting") {
      text = on ? `You are the boss. Should ${name} get a dragon?` : `The office is dark, but the question is saved. Should ${name} get a dragon?`;
      if (on || arch.kind === "temporal") reply = `<button data-boss="yes" class="main">Yes, one dragon</button> <button data-boss="no">No</button>`;
      if (!on && arch.kind === "temporal") text = `The office is dark, but Temporal can still take your answer. Should ${name} get a dragon?`;
    } else if (status === "working") {
      const last = view.trace.at(-1);
      const slow = view.history?.pending.find((p) => p.state === "STARTED");
      if (!on) text = arch.kind === "temporal" ? "The power is out. Temporal knows where we were." : "The power is out.";
      else if (last?.kind === "power_on" && slow) text = "Power is back. Temporal is waiting for the lost step to time out, then it will try again.";
      else text = last ? `${last.title}…` : "Opening the case…";
    } else if (status === "lost") {
      text = arch.kind === "graph" ? "The run died with the process, but its checkpoints are on disk. Someone has to pick it up again." : "The process died, and everything it knew died with it. All you can do is start over.";
      if (on) reply = `<button data-reopen class="main">${arch.kind === "graph" ? "Continue from the checkpoint" : "Start this case over"}</button>`;
    } else if (status === "failed") {
      text = `The case stopped: ${view.case.error}`;
      if (arch.kind !== "temporal" && on) reply = `<button data-reopen>Try again</button>`;
    } else if (status === "done") {
      const n = view.shipments.length;
      text = n > 1 ? `Oh no. ${name} got ${n} dragons.` : n ? `${name} has a dragon.` : `${name} does not get a dragon.`;
    }
    if (!on && !reply.includes("data-on")) reply += ` <button data-on>Turn the power back on</button>`;
    put(this.$(".say p"), esc(text));
    put(this.$(".reply"), reply);
  }

  paintLog() {
    const log = this.$(".log"), trace = this.view?.trace || [];
    const zero = trace[0]?.at;
    const rows = trace.map((t) => {
      if (t.layer === "office" && t.kind !== "error") return `<li class="power">${esc(t.title)}${t.kind === "crash" ? ` (process ${this.killed(t)} died)` : ""}</li>`;
      const extra = t.data.form ? JSON.stringify(t.data.form, null, 1) : t.kind === "retry" ? t.data.detail : t.data.prompt || "";
      const color = `style="color:var(--${t.layer},inherit)"`;
      return `<li class="${["error", "retry"].includes(t.kind) ? "bad" : ""}"><time>${(t.at - zero).toFixed(1)}s</time><span class="who" ${color}>${NAMES[t.layer] || esc(t.layer)}</span><span>${esc(t.title)}${extra ? `<pre>${esc(extra)}</pre>` : ""}</span></li>`;
    }).join("");
    const nearEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    if (put(log, rows || `<li style="display:block;border:0" class="empty">Nothing yet. Open a case to see each step as it happens.</li>`) && nearEnd) log.scrollTop = log.scrollHeight;
  }

  killed(crash) {
    return this.view.trace.findLast((t) => t.id < crash.id && !["you", "office"].includes(t.layer))?.pid ?? "?";
  }

  paintSaved() {
    const { view, arch } = this;
    let html;
    if (arch.kind === "script") {
      html = `<p>${view && ["working", "waiting"].includes(view.case.status) ? "<b>Everything about this case would be lost.</b> It exists only in the memory of one process." : "Nothing about a running case is saved. It lives in the memory of one process."}</p>`;
    } else if (arch.kind === "graph") {
      const saved = view?.checkpoints[0];
      html = `<p>${saved ? `<b>${view.checkpoints.length} checkpoints are on disk.</b> ${saved.next.length ? `Next node: <code>${esc(saved.next.join(", "))}</code>.` : "The graph has finished."} Someone must restart it.` : "LangGraph saves a checkpoint after every step."}</p>${saved ? `<pre tabindex="0" aria-label="Saved state" role="region">${esc(JSON.stringify(saved.state, null, 1))}</pre>` : ""}`;
    } else {
      const events = view?.history?.events || [];
      const done = events.filter((e) => e.type === "ACTIVITY_TASK_COMPLETED");
      html = `<p>${events.length ? `<b>${events.length} events are in Temporal’s history</b>, including ${done.length} finished ${done.length === 1 ? "Activity" : "Activities"} that will not run again. Any Worker can continue.` : "Temporal records every step in an Event History, outside this process."}</p>${done.length ? `<pre tabindex="0" aria-label="Finished Activities" role="region">${esc(done.map((e) => e.name).join("\n"))}</pre>` : ""}`;
    }
    put(this.$(".saved"), html);

    const counts = new Map();
    for (const t of view?.trace || []) if (["call", "model"].includes(t.kind)) counts.set(t.key, (counts.get(t.key) || 0) + 1);
    const models = [...counts].filter(([k]) => k.startsWith("model:"));
    const lines = [...counts].filter(([k]) => !k.startsWith("model:")).map(([k, n]) => [k, n, n > 1]);
    if (models.length) lines.unshift(["model calls while investigating", models.reduce((s, [, n]) => s + n, 0), models.some(([, n]) => n > 1)]);
    if (view) lines.push(["dragons shipped", view.shipments.length, view.shipments.length > 1]);
    put(this.$(".tally"), lines.map(([k, n, twice]) => `<li class="${twice ? "twice" : ""}"><span>${esc(k.replace("letter:1", "letter model call"))}</span><span>${n}${twice ? ", some repeated" : ""}</span></li>`).join("") || `<li class="empty">No calls yet</li>`);
  }

  paintResult() {
    const letter = this.view?.case.status === "done" && this.view.case.outcome?.letter;
    put(this.$(".result"), letter ? `<div class="letter">${esc(letter)}</div>` : "");
  }

  paintTabs() {
    const { arch, view } = this;
    const tabs = [];
    if (arch.kind === "temporal") tabs.push(["history", "Event History"]);
    if (arch.frameworks.includes("langgraph")) tabs.push(["map", "The graph"]);
    if (arch.kind === "graph") tabs.push(["travel", "Checkpoints"]);
    arch.code.forEach((c, i) => tabs.push([`code${i}`, c.path.split("/").at(-1)]));
    if (!tabs.some(([id]) => id === this.tab)) this.tab = tabs[0][0];
    put(this.$(".tabs"), tabs.map(([id, title]) => `<button role="tab" data-tab="${id}" aria-selected="${id === this.tab}" tabindex="${id === this.tab ? 0 : -1}">${esc(title)}</button>`).join(""));

    let html = "";
    if (this.tab === "history") html = this.historyTab(view?.history);
    else if (this.tab === "map") html = `<div class="map">${this.graphTab(view)}</div>`;
    else if (this.tab === "travel") html = this.travelTab(view);
    else {
      const file = arch.code[+this.tab.slice(4)];
      html = `<p class="where">This is the file that runs: <code>${esc(file.path)}</code></p><pre class="code" tabindex="0" role="region" aria-label="Code">${python(file.source)}</pre>`;
    }
    put(this.$(".tab"), html);
  }

  historyTab(history) {
    if (!history) return `<p class="empty">${live.temporal || !backend.connected ? "Open a case and Temporal’s real Event History appears here." : "Temporal is not running. Start it with <code>docker compose up -d</code>."}</p>`;
    const waiting = history.pending.map((p) => `<p class="pending"><b>${esc(p.name)}</b>: ${p.state === "STARTED" ? `attempt ${p.attempt} is running, as far as Temporal knows` : `attempt ${p.attempt} is waiting for a Worker`}${p.failure ? `. Last failure: ${esc(p.failure)}` : ""}</p>`).join("");
    const label = (t) => t.toLowerCase().split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
    return `${waiting}<ol class="events" tabindex="0" aria-label="Event History">${history.events.map((e) => `<li class="${e.quiet ? "quiet" : ""}"><span>${e.id}</span><span>${label(e.type)}</span><span><b>${esc(e.name)}</b>${e.attempt > 1 ? ` on attempt ${e.attempt}` : ""}${e.data != null && !e.quiet ? `<details><summary>data</summary><pre class="json">${esc(JSON.stringify(e.data, null, 1))}</pre></details>` : ""}</span></li>`).join("")}</ol>
      <p>The same history in Temporal’s own page: <a href="http://${new URL(backend.base || location.href).hostname}:8080/namespaces/default/workflows/${encodeURIComponent(this.caseId)}" target="_blank" rel="noreferrer">open the Temporal UI</a></p>`;
  }

  graphTab(view) {
    const agentGraph = this.arch.id === "cg";
    const at = { START: [40, 90], investigate: [200, 90], phone_boss: [390, 40], boss_decision: [580, 40], ship: [580, 140], write_letter: [760, 90], END: [900, 90] };
    if (agentGraph) Object.assign(at, { brief: [130, 90], investigate: [270, 90], file_form: [410, 90], phone_boss: [520, 30], boss_decision: [660, 30], ship: [640, 150], write_letter: [790, 90] });
    const lines = agentGraph
      ? [["START", "brief"], ["brief", "investigate"], ["investigate", "file_form"], ["file_form", "phone_boss", 1], ["file_form", "ship", 1], ["file_form", "write_letter", 1], ["file_form", "brief", 1], ["phone_boss", "boss_decision"], ["boss_decision", "ship", 1], ["boss_decision", "write_letter", 1], ["ship", "write_letter"], ["write_letter", "END"]]
      : [["START", "investigate"], ["investigate", "investigate", 1], ["investigate", "phone_boss", 1], ["investigate", "ship", 1], ["investigate", "write_letter", 1], ["phone_boss", "boss_decision"], ["boss_decision", "ship", 1], ["boss_decision", "write_letter", 1], ["ship", "write_letter"], ["write_letter", "END"]];
    const stages = (view?.trace || []).filter((t) => t.stage && !["you", "office"].includes(t.layer)).map((t) => ({ ask_boss: "phone_boss", letter: "write_letter" })[t.stage] || t.stage);
    const seen = new Set(stages), status = view?.case.status;
    if (view?.case.decision != null) seen.add("boss_decision");
    const now = status === "waiting" ? "boss_decision" : status === "working" ? stages.at(-1) : null;
    const wide = agentGraph ? 106 : 124;
    const edge = ([a, b, dashed]) => {
      const [x1, y1] = at[a], [x2, y2] = at[b], dash = dashed ? 'stroke-dasharray="6 5"' : "";
      if (a === b) return `<path d="M${x1 - 25} ${y1 + 20}C${x1 - 40} ${y1 + 65} ${x1 + 40} ${y1 + 65} ${x1 + 25} ${y1 + 22}" ${dash} marker-end="url(#a${this.n})"/>`;
      if (x2 < x1 - 200) return `<path d="M${x1} ${y1 + 20}C${x1} ${y1 + 80} ${x2} ${y1 + 80} ${x2} ${y2 + 22}" ${dash} marker-end="url(#a${this.n})"/>`;
      if (Math.abs(x2 - x1) < 40) return `<path d="M${x1} ${y1 + 20}L${x2} ${y2 - 22}" ${dash} marker-end="url(#a${this.n})"/>`;
      const half = (n) => (n === "START" || n === "END" ? 30 : wide / 2);
      return `<path d="M${x1 + half(a)} ${y1}L${x2 - half(b) - 3} ${y2}" ${dash} marker-end="url(#a${this.n})"/>`;
    };
    const node = (name) => {
      const [x, y] = at[name], end = name === "START" || name === "END", w = end ? 60 : wide;
      const fill = name === now ? "var(--accent)" : seen.has(name) ? "color-mix(in srgb, var(--accent) 30%, var(--surface))" : "var(--surface-2)";
      const ink = name === now ? "var(--on-accent)" : "var(--text-1)";
      return `<rect x="${x - w / 2}" y="${y - 20}" width="${w}" height="40" rx="${end ? 20 : 8}" fill="${fill}" stroke="var(--langgraph)" stroke-width="2.5"/><text x="${x}" y="${y + 5}" text-anchor="middle" font-size="14" font-weight="600" fill="${ink}">${name}</text>`;
    };
    const agents = this.arch.id === "cg" ? "<p>The <code>investigate</code> node is itself a compiled LangGraph graph, returned by <code>create_agent</code>.</p>" : "";
    return `<div class="table" tabindex="0" role="region" aria-label="Graph"><svg viewBox="0 0 940 190" style="min-width:680px" role="img" aria-label="The graph. ${now ? `Now at ${now}.` : ""}"><defs><marker id="a${this.n}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0l10 5-10 5z" fill="var(--text-3)"/></marker></defs><g fill="none" stroke="var(--text-3)" stroke-width="2">${lines.map(edge).join("")}</g>${Object.keys(at).map(node).join("")}</svg></div><p>The strong colour is where the case is now. The pale colour is where it has been. Dashed lines are conditional edges: a function picks one.</p>${agents}`;
  }

  travelTab(view) {
    if (!view?.checkpoints.length) return `<p class="empty">Each finished step adds a checkpoint here. When the case ends you can go back to any of them.</p>`;
    const can = ["done", "waiting"].includes(view.case.status) && live.office?.alive;
    return `<p>Newest first. Go back to a checkpoint and LangGraph runs everything after it again. Old checkpoints are kept, so history branches instead of being erased.</p><ol class="checkpoints">${view.checkpoints.map((c) => `<li><span>Step ${c.step}. ${c.next.length ? `About to run <code>${esc(c.next.join(", "))}</code>` : "Finished"}</span>${c.next.length && c.next[0] !== "__start__" ? `<button data-rewind="${esc(c.id)}" ${can ? "" : "disabled"}>Go back here</button>` : ""}</li>`).join("")}</ol>`;
  }
}

export function defineDemo() { customElements.define("agency-demo", AgencyDemo); }
