import { api, backend, esc, live, python } from "./util.js";
import { findBackend, openBackendDialog } from "./backend.js";
import { defineDemo } from "./demo.js";
import { defineChooser } from "./chooser.js";

const CHAPTERS = [
  ["welcome", "The first day"],
  "One at a time",
  ["pydantic-ai", "Pydantic AI, the clerk"],
  ["langchain", "LangChain, the specialist"],
  ["langgraph", "LangGraph, the map"],
  ["temporal", "Temporal, the logbook"],
  "Two together",
  ["pydantic-langchain", "Pydantic AI + LangChain"],
  ["langchain-langgraph", "LangChain + LangGraph"],
  ["pydantic-langgraph", "Pydantic AI + LangGraph"],
  ["pydantic-temporal", "Pydantic AI + Temporal"],
  ["langchain-temporal", "LangChain + Temporal"],
  ["langgraph-temporal", "LangGraph + Temporal"],
  "Three together",
  ["pydantic-langgraph-temporal", "Pydantic AI + LangGraph + Temporal"],
  ["langchain-langgraph-temporal", "LangChain + LangGraph + Temporal"],
  ["pydantic-langchain-langgraph", "Pydantic AI + LangChain + LangGraph"],
  ["pydantic-langchain-temporal", "Pydantic AI + LangChain + Temporal"],
  "All four, and choosing",
  ["all-four", "The whole agency"],
  ["choose", "Which ones do I need?"],
  ["final-shift", "Your final shift"],
];
const PAGES = CHAPTERS.filter(Array.isArray);
const page = document.getElementById("page"), menu = document.getElementById("menu"), menuButton = document.getElementById("menu-button");
const read = new Set(JSON.parse(localStorage.getItem("chapters-read") || "[]"));

// --- small teaching components ---

class TryCode extends HTMLElement {
  async connectedCallback() {
    const name = this.getAttribute("name"), recorded = live.snippets[name];
    const file = backend.connected ? await api(`snippets/${name}`).catch(() => recorded) : recorded;
    this.innerHTML = `<header><b>${esc(this.getAttribute("title"))}</b><button class="main"></button></header>
      <pre class="code" tabindex="0">${python(file.source.trim())}</pre>
      <p class="recorded" hidden>Recorded output</p><pre class="out" role="status" hidden></pre>
      <p class="where"></p>`;
    const button = this.querySelector("button"), out = this.querySelector(".out"), label = this.querySelector(".recorded");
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
      ran = true; label.hidden = true; out.hidden = false; button.disabled = false;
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

function drawMenu(current) {
  let n = 0;
  menu.innerHTML = CHAPTERS.map((c) => (Array.isArray(c)
    ? `<a href="#${c[0]}" class="${read.has(c[0]) ? "read" : ""}" ${c[0] === current ? 'aria-current="page"' : ""}><span>${n++}</span><span>${c[1]}</span></a>`
    : `<h2>${c}</h2>`)).join("");
}

async function show() {
  const id = PAGES.some(([p]) => p === location.hash.slice(1)) ? location.hash.slice(1) : "welcome";
  const i = PAGES.findIndex(([p]) => p === id);
  menu.classList.remove("open"); menuButton.setAttribute("aria-expanded", "false");
  drawMenu(id);
  const response = await fetch(`chapters/${id}.html`, { cache: "no-cache" });
  const html = response.ok ? await response.text() : `<h1>${PAGES[i][1]}</h1><p class="lead">This chapter is being written right now. The page will update by itself when it is ready.</p>`;
  if (id !== (location.hash.slice(1) || "welcome") && location.hash) return;
  page.innerHTML = html + `<nav class="next" aria-label="Next chapter">${i ? `<a class="button" href="#${PAGES[i - 1][0]}">Back: ${PAGES[i - 1][1]}</a>` : "<span></span>"}${PAGES[i + 1] ? `<a class="button main" href="#${PAGES[i + 1][0]}">Next: ${PAGES[i + 1][1]}</a>` : ""}</nav>`;
  page.querySelectorAll("pre[data-py]").forEach((pre) => { pre.className = "code"; pre.tabIndex = 0; pre.innerHTML = python(pre.textContent.trim()); });
  page.querySelectorAll('.links a, main a[href^="http"]').forEach((a) => { a.target = "_blank"; a.rel = "noreferrer"; });
  document.title = `${PAGES[i][1]} · Dragon Adoption Agency`;
  const place = JSON.parse(sessionStorage.getItem("place") || "null");
  sessionStorage.removeItem("place");
  scrollTo(0, place?.id === id ? place.y : 0);
  page.querySelector(".next .main")?.addEventListener("click", () => { read.add(id); localStorage.setItem("chapters-read", JSON.stringify([...read])); });
  page.dataset.chapter = id;
}

menuButton.onclick = () => menuButton.setAttribute("aria-expanded", menu.classList.toggle("open"));
addEventListener("hashchange", show);

// --- content first, then a backend if there is one ---

const content = (name) => fetch(`data/${name}.json`, { cache: "no-cache" }).then((r) => r.json());
const keepPlace = () => sessionStorage.setItem("place", JSON.stringify({ id: page.dataset.chapter, y: scrollY }));
const [shipped, snippets] = await Promise.all([content("course"), content("snippets")]);
live.course = shipped;
live.snippets = snippets;

customElements.define("try-code", TryCode);
customElements.define("quick-check", QuickCheck);
customElements.define("layer-stack", LayerStack);
customElements.define("from-docs", FromDocs);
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
    await show();
  },
  onNewVersion() { keepPlace(); location.reload(); }, // you saved a file
});
