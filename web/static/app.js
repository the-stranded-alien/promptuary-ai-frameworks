// Starts the course. The pages, Settings, Help and search are in kit/. Here is what only this course has.
import { start, COPY, keepPlace, lessonButtons, show } from "./kit/lessons.js";
import { findBackend, openBackendDialog } from "./backend.js";
import { defineChooser } from "./chooser.js";
import { CHECKED } from "./course.js";
import { defineDemo } from "./demo.js";
import { drawLanes } from "./lanes.js";
import { TeamBuilder } from "./team.js";
import { api, backend, esc, live, python } from "./util.js";
import { ROOT } from "./kit/address.js";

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

/** "Lesson 2 of 4", how long it takes, and which version it was checked with. */
function facts(info, page) {
  const listed = [...page.querySelectorAll(".docs-map")].map((d) => d.textContent).join(" "); // lists of links are not read
  const words = (text) => text.split(/\s+/).length, minutes = Math.max(2, Math.round((words(page.textContent) - words(listed)) / 200)), { group } = info;
  const version = group.guide && live.course.versions?.[group.guide];
  const date = new Date(CHECKED).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return `<p class="facts"><span>${group.title}${group.items.length > 1 ? `, lesson ${info.lesson} of ${group.items.length}` : ""}</span><span>${minutes} min</span>${version ? `<span>Checked with version ${version} on ${date}</span>` : ""}${lessonButtons(info)}</p>`;
}

/** After a lesson is on the page: lanes, and a box with a Copy button around each piece of code. */
function draw(page) {
  drawLanes(page);
  page.querySelectorAll("pre[data-py], pre[data-sh], pre[data-text]").forEach((pre, n) => {
    const box = document.createElement("div");
    box.className = "codebox";
    pre.replaceWith(box);
    pre.className = "code"; pre.tabIndex = 0; pre.setAttribute("role", "region"); pre.ariaLabel = `Code ${n + 1}`; if ("py" in pre.dataset) pre.innerHTML = python(pre.textContent.trim());
    box.innerHTML = COPY; box.prepend(pre);
  });
}

// --- content first, then a backend if there is one ---

const content = (name) => fetch(new URL(`data/${name}.json`, ROOT), { cache: "no-cache" }).then((r) => r.json());
const [shipped, snippets] = await Promise.all([content("course"), content("snippets")]);
live.course = shipped;
live.snippets = snippets;

defineDemo();
defineChooser();
await start({ facts, draw, elements: { "try-code": TryCode, "layer-stack": LayerStack, "from-docs": FromDocs, "team-builder": TeamBuilder } });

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
