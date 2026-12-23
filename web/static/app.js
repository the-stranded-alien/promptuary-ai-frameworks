import { api, backend, esc, live, python } from "./util.js";
import { findBackend, openBackendDialog } from "./backend.js";
import { defineDemo } from "./demo.js";
import { defineChooser } from "./chooser.js";
import { StepDiagram, drawLanes } from "./diagram.js";
import { LiveChart } from "./charts.js";
import { TeamBuilder } from "./team.js";
import { CHECKED, GROUPS, PAGES } from "./chapters.js";
import { icon } from "./icons.js";
import { readLessons, saveLessons } from "./saved.js";
import { setUpShell, slug, toast } from "./shell.js";

const page = document.getElementById("page"), menu = document.getElementById("menu"), menuButton = document.getElementById("menu-button");

// --- small teaching components ---

const COPY = `<button class="pr-icon-btn copy" aria-label="Copy the code" data-tooltip="Copy the code">${icon("Copy")}</button>`;
addEventListener("click", async (e) => {
  const button = e.target.closest(".copy");
  if (!button) return;
  try { await navigator.clipboard.writeText(button.closest("try-code, .codebox").querySelector(".code").textContent); toast("Copied."); } catch { toast("The browser didn’t allow copying. Select the code and copy it yourself."); }
});

class TryCode extends HTMLElement {
  async connectedCallback() {
    const name = this.getAttribute("name"), recorded = live.snippets[name];
    const file = backend.connected ? await api(`snippets/${name}`).catch(() => recorded) : recorded;
    this.innerHTML = `<header><b>${esc(this.getAttribute("heading"))}</b>${COPY}<button class="run main"></button></header>
      <pre class="code" tabindex="0" role="region" aria-label="Code: ${esc(this.getAttribute("heading"))}">${python(file.source.trim())}</pre>
      <p class="recorded" hidden>Output</p><pre class="out" role="status" hidden></pre>
      <p class="where"></p>`;
    const button = this.querySelector(".run"), out = this.querySelector(".out"), label = this.querySelector(".recorded");
    let ran = false;
    this.refresh = () => {
      button.textContent = !backend.connected ? "Connect to run it" : ran ? "Run it again" : "Run it";
      button.classList.toggle("main", backend.connected);
      this.querySelector(".where").innerHTML = backend.connected ? `Change <code>${esc(file.path)}</code> in your editor, save, and run it again.` : `This is <code>${esc(file.path)}</code> in the project.`;
      if (ran) return;
      label.hidden = out.hidden = backend.connected || !file.output;
      out.textContent = file.output || "";
    };
    this.refresh();
    addEventListener("agency-live", this.refresh);
    button.onclick = async () => {
      if (!backend.connected) return openBackendDialog();
      button.disabled = true; button.textContent = "Running…";
      try {
        const result = await api(`snippets/${name}/run`, {});
        out.textContent = result.output || "(no output)";
        out.classList.toggle("bad", !result.ok);
      } catch (error) { out.textContent = error.message; out.classList.add("bad"); }
      ran = true; label.hidden = out.hidden = false; button.disabled = false;
      this.refresh();
    };
  }
  disconnectedCallback() { removeEventListener("agency-live", this.refresh); }
}

class QuickCheck extends HTMLElement {
  connectedCallback() {
    const answers = [...this.querySelectorAll("li")].map((li) => ({ html: li.innerHTML, right: li.hasAttribute("right") }));
    const question = this.querySelector("p").innerHTML, why = this.querySelector("div").innerHTML;
    this.innerHTML = `<p>${question}</p>${answers.map((a, i) => `<button data-i="${i}">${a.html}</button>`).join("")}<div class="why" role="status"></div>`;
    this.addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (!button) return;
      const right = answers[button.dataset.i].right;
      button.className = right ? "right" : "wrong";
      this.querySelector(".why").innerHTML = right ? `Yes. ${why}` : "Not quite. Try another one.";
    });
  }
}

const ROLES = {
  temporal: ["Temporal", "Keeps the case alive. Records every step, retries, waits."],
  langgraph: ["LangGraph", "Decides which step comes next. Holds the state of the case."],
  pydantic_ai: ["Pydantic AI", "Investigates with tools and returns a checked form."],
  langchain: ["LangChain", "Runs its own agent loop, shaped by middleware."],
};
class LayerStack extends HTMLElement {
  connectedCallback() {
    const layers = this.getAttribute("layers").split(" "), roles = { ...ROLES };
    for (const el of this.querySelectorAll("[for]")) roles[el.getAttribute("for")] = [ROLES[el.getAttribute("for")][0], el.innerHTML];
    const box = (id, inside = "") => `<div class="layer" style="--c:var(--${id})"><b>${roles[id][0]}</b><span>${roles[id][1]}</span>${inside}</div>`;
    const agents = layers.filter((l) => l === "pydantic_ai" || l === "langchain");
    const outer = layers.filter((l) => !agents.includes(l));
    const inner = agents.length > 1 ? `<div class="side">${agents.map((a) => box(a).replace('class="layer"', 'class="layer" data-side')).join("")}</div>` : agents.map((a) => box(a)).join("");
    this.innerHTML = outer.reduceRight((inside, id) => box(id, inside), inner);
  }
}

class FromDocs extends HTMLElement {
  connectedCallback() {
    if (this.done) return;
    this.done = true;
    this.innerHTML = `<p>${this.innerHTML.trim()}</p><a href="${this.getAttribute("href")}" target="_blank" rel="noreferrer">Official docs: ${esc(this.getAttribute("from"))}</a>`;
  }
}

// --- pages ---

let current;
const OWN = { "pydantic-ai": "pydantic_ai", langchain: "langchain", langgraph: "langgraph", temporalio: "temporal", "pydantic-ai-harness": "pydantic_ai" }; // package → colour
const place = () => { const [id, section] = location.hash.slice(1).split("/"); return { id: PAGES.some((p) => p.id === id) ? id : "welcome", section }; };

function drawMenu() {
  const read = readLessons();
  let part;
  const share = Math.round((PAGES.filter((p) => read.has(p.id)).length / PAGES.length) * 100);
  menu.innerHTML = `<div class="menu-progress"><p><b>Your progress</b><span>${PAGES.filter((p) => read.has(p.id)).length} of ${PAGES.length}</span></p><div class="bar" aria-hidden="true"><i style="width:${share}%"></i></div></div><div class="menu-list">${GROUPS.map((g) => {
    const done = g.items.filter((p) => read.has(p.id)).length, here = g.items.some((p) => p.id === current);
    const head = g.part && g.part !== part ? `<p class="menu-part">${g.part}</p>` : "";
    part = g.part;
    return `${head}<details ${here || menu.querySelector(`details[data-group="${g.title}"]`)?.open ? "open" : ""} data-group="${g.title}"><summary>${icon("Down", 16)}<b ${OWN[g.guide] ? `style="--fw:var(--${OWN[g.guide]})"` : ""}>${g.title}</b><small aria-label="${done} of ${g.items.length} done">${done}/${g.items.length}</small></summary>${g.items.map((p) => `
      <a href="#${p.id}" ${p.id === current ? 'aria-current="page"' : ""}><span>${p.name}</span>${read.has(p.id) ? `<span class="done">${icon("Check", 16)}<span class="sr">done</span></span>` : ""}</a>`).join("")}</details>`;
  }).join("")}</div>
  <div class="menu-foot"><p>${icon("Lock", 16)}Runs on your device. Nothing is uploaded.</p><p><a href="https://github.com/the-stranded-alien/promptuary-ai-frameworks" target="_blank" rel="noopener">Code on GitHub</a></p><a href="https://promptuary.in" target="_blank" rel="noopener">More Promptuary apps</a></div>`;
}

/** "Lesson 2 of 4", how long it takes, and which version it was checked with. */
function facts(info) {
  const listed = [...page.querySelectorAll(".docs-map")].map((d) => d.textContent).join(" "); // lists of links are not read
  const words = (text) => text.split(/\s+/).length, minutes = Math.max(2, Math.round((words(page.textContent) - words(listed)) / 200)), { group } = info;
  const version = group.guide && live.course.versions?.[group.guide];
  const date = new Date(CHECKED).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return `<p class="facts"><span>${group.title}${group.items.length > 1 ? `, lesson ${info.lesson} of ${group.items.length}` : ""}</span><span>${minutes} min</span>${version ? `<span>Checked with version ${version} on ${date}</span>` : ""}</p>`;
}

function contents(id) {
  const heads = [...page.querySelectorAll("h2")].filter((h) => !h.closest("agency-demo, .chooser"));
  heads.forEach((h) => (h.id = slug(h.textContent)));
  if (heads.length < 3) return;
  const nav = document.createElement("nav");
  nav.className = "contents"; nav.ariaLabel = "On this page";
  nav.innerHTML = `<b>On this page</b>${heads.map((h) => `<a href="#${id}/${h.id}">${esc(h.textContent)}</a>`).join("")}`;
  page.prepend(nav);
  followSection(heads, nav);
}

/** Marks the section you are reading in "On this page". */
let following;
function followSection(heads, nav) {
  removeEventListener("scroll", following);
  following = () => {
    const at = heads.findLast((h) => h.getBoundingClientRect().top < 140) ?? heads[0];
    const link = nav.querySelector(`a[href$="/${at.id}"]`);
    if (link.hasAttribute("aria-current")) return;
    nav.querySelector("[aria-current]")?.removeAttribute("aria-current");
    link.setAttribute("aria-current", "true");
  };
  addEventListener("scroll", following, { passive: true });
  following();
}

/** On the first page, offer the next lesson you have not read. */
function offerNext() {
  const button = document.getElementById("continue"), read = readLessons(), next = PAGES.find((p) => p.id !== "welcome" && !read.has(p.id));
  if (!button || !next || !PAGES.some((p) => p.id !== "welcome" && read.has(p.id))) return;
  button.href = `#${next.id}`;
  button.textContent = `Continue: ${next.name}`;
}

const jump = (section) => { const target = section && page.querySelector(`[id="${CSS.escape(section)}"]`); target?.scrollIntoView(); return !!target; };

async function show({ again = false } = {}) {
  const { id, section } = place(), i = PAGES.findIndex((p) => p.id === id), first = !current;
  closeMenu();
  if (id === current && !again) { if (!jump(section)) scrollTo(0, 0); return; }
  const response = await fetch(`chapters/${id}.html`, { cache: "no-cache" }).catch(() => ({ ok: false }));
  const html = response.ok ? await response.text() : `<h1>${PAGES[i].name}</h1><p class="lead">This page couldn’t be loaded. Check your connection, then reload.</p>`;
  if (id !== place().id) return; // you have already gone somewhere else
  current = id;
  drawMenu();
  const link = (p, side) => (p ? `<a class="next-link ${side}" href="#${p.id}"><small>${side === "back" ? "Back" : "Next"}</small>${p.name}</a>` : "<span></span>");
  page.className = PAGES[i].group.part ? "story" : "guide";
  const own = OWN[PAGES[i].group.guide];
  if (own) { page.dataset.fw = own; page.style.setProperty("--fw", `var(--${own})`); } else delete page.dataset.fw;
  page.innerHTML = html + `<nav class="next" aria-label="Previous and next lesson">${link(PAGES[i - 1], "back")}${link(PAGES[i + 1], "on")}</nav>`;
  if (id !== "welcome") page.querySelector("h1").insertAdjacentHTML("beforebegin", facts(PAGES[i]));
  drawLanes(page);
  contents(id);
  offerNext();
  page.querySelectorAll("pre[data-py], pre[data-sh], pre[data-text]").forEach((pre, n) => {
    const box = document.createElement("div");
    box.className = "codebox";
    pre.replaceWith(box);
    pre.className = "code"; pre.tabIndex = 0; pre.setAttribute("role", "region"); pre.ariaLabel = `Code ${n + 1}`; if ("py" in pre.dataset) pre.innerHTML = python(pre.textContent.trim());
    box.innerHTML = COPY; box.prepend(pre);
  });
  [...page.querySelectorAll(".table")].forEach((box, n) => { if (!box.closest("agency-demo")) { box.tabIndex = 0; box.setAttribute("role", "region"); box.ariaLabel = `Table ${n + 1}`; } });
  page.querySelectorAll('a[href^="http"]').forEach((a) => { a.target = "_blank"; a.rel = "noreferrer"; });
  document.title = id === "welcome" ? "AI Frameworks" : `${PAGES[i].name} · AI Frameworks`;
  const before = JSON.parse(sessionStorage.getItem("place") || "null");
  sessionStorage.removeItem("place");
  if (before?.id === id) scrollTo(0, before.y);
  else if (!jump(section)) scrollTo(0, 0);
  if (!first) page.focus({ preventScroll: true });
  page.querySelector(".next .on")?.addEventListener("click", () => saveLessons(readLessons().add(id)));
  if (!PAGES[i + 1]) saveLessons(readLessons().add(id));
}

function closeMenu(back) {
  if (!document.body.classList.contains("menu-open")) return;
  document.body.classList.remove("menu-open");
  menuButton.setAttribute("aria-expanded", "false");
  if (back) menuButton.focus();
}
menuButton.onclick = () => {
  if (document.body.classList.contains("menu-open")) return closeMenu();
  document.body.classList.add("menu-open");
  menuButton.setAttribute("aria-expanded", "true");
  menu.querySelector("[aria-current]")?.focus();
};
addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) closeMenu(true); });
addEventListener("click", (e) => { if (e.target === document.querySelector(".frame")) closeMenu(); });
addEventListener("hashchange", () => { if (location.hash !== "#page") show(); });
document.querySelector(".skip").onclick = (e) => { e.preventDefault(); page.focus(); };
addEventListener("progress", drawMenu);
setUpShell({ step(by) { const next = PAGES[PAGES.findIndex((p) => p.id === current) + by]; if (next) location.hash = next.id; } });

// --- content first, then a backend if there is one ---

const content = (name) => fetch(`data/${name}.json`, { cache: "no-cache" }).then((r) => r.json());
const keepPlace = () => sessionStorage.setItem("place", JSON.stringify({ id: current, y: scrollY }));
const [shipped, snippets] = await Promise.all([content("course"), content("snippets")]);
live.course = shipped;
live.snippets = snippets;

customElements.define("try-code", TryCode);
customElements.define("quick-check", QuickCheck);
customElements.define("layer-stack", LayerStack);
customElements.define("from-docs", FromDocs);
customElements.define("step-diagram", StepDiagram);
customElements.define("live-chart", LiveChart);
customElements.define("team-builder", TeamBuilder);
defineDemo();
defineChooser();
await show();

findBackend({
  // Your own copy of the code may differ from the published one, so show what will really run.
  async onChange() {
    const course = backend.connected ? await api("course").catch(() => shipped) : live.course;
    if (JSON.stringify(course.architectures) === JSON.stringify(live.course.architectures)) return;
    live.course = course;
    keepPlace();
    await show({ again: true });
  },
  onNewVersion() { keepPlace(); location.reload(); }, // you saved a file
});
