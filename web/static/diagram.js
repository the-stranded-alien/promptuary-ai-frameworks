// <step-diagram name="…" heading="…">: boxes and arrows you walk through one step at a time. The scenes are in scenes.js.
// It also turns every <ol class="trace"> into lanes, one for each framework, so you see who has the work.
import { animate } from "./vendor/motion.js";
import { icon } from "./icons.js";
import { SCENES } from "./scenes.js";
import { esc } from "./util.js";

const PITCH_X = 184, PITCH_Y = 126, BOX_X = 138, BOX_Y = 74, PAD_X = 12, PAD_TOP = 26, PAD_BOTTOM = 14;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const rich = (text) => esc(text).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*([^*]+)\*/g, "<b>$1</b>");
const KINDS = { p: "pydantic_ai", c: "langchain", g: "langgraph", t: "temporal" };

const centre = ([x, y]) => [PAD_X + x * PITCH_X + BOX_X / 2, PAD_TOP + y * PITCH_Y + BOX_Y / 2];
/** The point where a line from the centre towards `to` leaves the box. */
function edgeOf([cx, cy], [tx, ty], gap) {
  const dx = tx - cx, dy = ty - cy, k = Math.min((BOX_X / 2 + gap) / Math.abs(dx || 1e-9), (BOX_Y / 2 + gap) / Math.abs(dy || 1e-9));
  return [cx + dx * k, cy + dy * k];
}

/** "a>b", "a-b" (no arrowhead), "a~b" (bends out of the way), each with an optional ":label". */
function line(text, boxes) {
  const [, from, how, to, , label] = text.match(/^(\w+)([>~-])(\w+)(:(.*))?$/), a = centre(boxes[from]), b = centre(boxes[to]);
  const bend = how === "~" ? 0.34 : 0, mid = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * bend, (a[1] + b[1]) / 2 + (b[0] - a[0]) * bend];
  const [x1, y1] = edgeOf(a, bend ? mid : b, 3), [x2, y2] = edgeOf(b, bend ? mid : a, how === "-" ? 3 : 7);
  const at = bend ? [(x1 + 2 * mid[0] + x2) / 4, (y1 + 2 * mid[1] + y2) / 4] : [(x1 + x2) / 2, (y1 + y2) / 2];
  return { from, to, label, at, arrow: how !== "-", d: bend ? `M${x1} ${y1}Q${mid[0]} ${mid[1]} ${x2} ${y2}` : `M${x1} ${y1}L${x2} ${y2}` };
}

let made = 0;
export class StepDiagram extends HTMLElement {
  connectedCallback() {
    if (this.scene) return;
    const scene = (this.scene = SCENES[this.getAttribute("name")]), id = `diagram-${++made}`;
    this.lines = (scene.lines || []).map((l) => line(l, scene.boxes));
    const places = Object.values(scene.boxes), w = Math.max(...places.map((b) => b[0])) * PITCH_X + BOX_X + PAD_X * 2, h = Math.max(...places.map((b) => b[1])) * PITCH_Y + BOX_Y + PAD_TOP + PAD_BOTTOM;
    const longest = scene.steps.reduce((a, s) => (s.text.length > a.length ? s.text : a), "");
    this.innerHTML = `<header><b>${esc(this.getAttribute("heading"))}</b><span class="count"></span></header>
      <div class="stage-scroll" tabindex="0" role="region" aria-label="Drawing: ${esc(this.getAttribute("heading"))}"><div class="stage" style="--w:${w};--h:${h}">
        <svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs>${["", "-on"].map((s) => `<marker id="${id}${s}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="${s ? 5 : 6}" markerHeight="${s ? 5 : 6}" orient="auto-start-reverse"><path class="head${s}" d="M0 0L10 5L0 10z"/></marker>`).join("")}</defs>
          ${this.lines.map((l) => `<path class="line" d="${l.d}" ${l.arrow ? `marker-end="url(#${id})"` : ""}/>`).join("")}</svg>
        ${Object.entries(scene.boxes).map(([key, [x, y, name, sub, kind]]) => `<div class="box" data-box="${key}" style="--x:${PAD_X + x * PITCH_X};--y:${PAD_TOP + y * PITCH_Y}${KINDS[kind] ? `;--c:var(--${KINDS[kind]})` : ""}" ${kind ? `data-kind="${kind}"` : ""}><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`).join("")}
        ${this.lines.map((l) => (l.label ? `<span class="line-label" style="--x:${l.at[0]};--y:${l.at[1]}">${esc(l.label)}</span>` : "")).join("")}
        <span class="packet" hidden></span></div></div>
      ${scene.panel ? `<div class="panel"><p>${esc(scene.panel)}</p><ul></ul></div>` : ""}
      <div class="caption"><p aria-hidden="true">${rich(longest)}</p><p role="status"></p></div>
      <div class="player"><button class="btn back">Back</button><button class="btn main forth">Next</button><button class="btn play"></button><span class="dots" aria-hidden="true">${scene.steps.map(() => "<i></i>").join("")}</span></div>`;
    this.id_ = id;
    this.stage = this.querySelector(".stage"); this.packet = this.querySelector(".packet"); this.paths = [...this.querySelectorAll("path.line")];
    if (scene.panel) this.querySelector(".panel ul").style.setProperty("--rows", Math.max(...scene.steps.map((_, i) => this.panelAt(i).length)));
    this.querySelector(".back").onclick = () => { this.pause(); this.go(this.at - 1); };
    this.querySelector(".forth").onclick = () => { this.pause(); this.go(this.at === scene.steps.length - 1 ? 0 : this.at + 1); };
    this.querySelector(".play").onclick = () => { if (this.timer) return this.pause(); if (this.at === scene.steps.length - 1) this.go(0); this.play(); };
    this.go(0);
  }
  disconnectedCallback() { this.pause(); }

  /** What the panel holds after step i: "set" starts afresh, "add" writes below. */
  panelAt(i) { return this.scene.steps.slice(0, i + 1).reduce((all, s) => [...(s.set || all), ...(s.add || [])], []); }
  marksAt(i) { return this.scene.steps.slice(0, i + 1).reduce((all, s) => ({ ...(s.fresh ? {} : all), ...s.mark }), {}); }

  go(i) {
    const { steps } = this.scene, step = steps[i], [from, to] = (step.go || "").split(">"), before = i ? this.panelAt(i - 1) : [], marks = this.marksAt(i);
    if (!step) return;
    this.at = i;
    const active = new Set([to, ...(step.on || [])]);
    for (const box of this.querySelectorAll(".box")) { box.classList.toggle("on", active.has(box.dataset.box)); box.dataset.mark = marks[box.dataset.box] || ""; }
    this.lines.forEach((l, n) => {
      const on = (l.from === from && l.to === to) || (!l.arrow && l.from === to && l.to === from);
      this.paths[n].classList.toggle("on", on);
      if (l.arrow) this.paths[n].setAttribute("marker-end", `url(#${this.id_}${on ? "-on" : ""})`);
    });
    const list = this.querySelector(".panel ul");
    if (list) list.innerHTML = this.panelAt(i).map((t, n) => `<li ${before[n] === t ? "" : 'class="new"'}>${rich(t)}</li>`).join("");
    this.querySelector('[role="status"]').innerHTML = rich(step.text);
    this.querySelector(".count").textContent = `Step ${i + 1} of ${steps.length}`;
    this.querySelectorAll(".dots i").forEach((dot, n) => dot.classList.toggle("on", n <= i));
    this.querySelector(".back").disabled = !i;
    this.querySelector(".forth").textContent = i === steps.length - 1 ? "Start again" : "Next";
    this.drawPlay();
    this.move(from, to, step.say);
    this.follow(to || step.on?.[0]);
  }

  /** A little label travels from one box to the next and stays on its edge. */
  move(from, to, say) {
    this.packet.hidden = !say;
    if (!say) return;
    this.packet.textContent = say;
    const spot = (key) => { const box = this.querySelector(`[data-box="${key}"]`); return { x: box.offsetLeft + box.offsetWidth / 2 - this.packet.offsetWidth / 2, y: box.offsetTop - this.packet.offsetHeight / 2 }; };
    const end = spot(to), start = from ? spot(from) : end;
    for (const point of [start, end]) point.x = Math.max(0, Math.min(point.x, this.stage.offsetWidth - this.packet.offsetWidth));
    this.moving?.revert?.();
    if (still() || !from) { this.packet.style.transform = `translate(${end.x}px,${end.y}px)`; return; }
    this.moving = animate(this.packet, { translateX: [start.x, end.x], translateY: [start.y, end.y], duration: 650, ease: "inOutQuad" });
  }
  /** On a phone the drawing is wider than the screen: bring the active box into view, without moving the page. */
  follow(key) {
    const scroll = this.querySelector(".stage-scroll"), box = key && this.querySelector(`[data-box="${key}"]`);
    if (box && scroll.scrollWidth > scroll.clientWidth) scroll.scrollTo({ left: box.offsetLeft + box.offsetWidth / 2 - scroll.clientWidth / 2, behavior: still() ? "auto" : "smooth" });
  }

  play() {
    const wait = 1400 + this.scene.steps[this.at].text.length * 38;
    this.timer = setTimeout(() => { this.timer = null; if (this.at < this.scene.steps.length - 1) { this.go(this.at + 1); if (this.at < this.scene.steps.length - 1) this.play(); } this.drawPlay(); }, wait);
    this.drawPlay();
  }
  pause() { clearTimeout(this.timer); this.timer = null; if (this.isConnected) this.drawPlay(); }
  drawPlay() { const html = this.timer ? `${icon("Pause", 16)}Pause` : `${icon("Play", 16)}Play`, button = this.querySelector(".play"); if (button.shown !== html) button.innerHTML = button.shown = html; }
}

const LANES = { t: "Temporal", g: "LangGraph", p: "Pydantic AI", c: "LangChain", you: "You" };
/** <ol class="trace"> with a <span class="tag g"> at the start of each line gets one lane for each name. */
export function drawLanes(page) {
  for (const list of page.querySelectorAll("ol.trace")) {
    const rows = [...list.children].map((li) => ({ li, owner: Object.keys(LANES).find((k) => li.querySelector(".tag")?.classList.contains(k)) }));
    const lanes = Object.keys(LANES).filter((k) => rows.some((r) => r.owner === k));
    if (lanes.length < 2 || rows.some((r) => !r.owner)) continue;
    list.classList.add("lanes"); list.style.setProperty("--lanes", lanes.length);
    rows.forEach(({ li, owner }, i) => {
      const at = lanes.indexOf(owner), next = rows[i + 1] ? lanes.indexOf(rows[i + 1].owner) : at, text = document.createElement("div");
      text.append(...li.childNodes);
      li.innerHTML = `<div class="rail" aria-hidden="true">${lanes.map((k) => `<i data-lane="${k}"></i>`).join("")}<b data-lane="${owner}" style="--at:${at}">${i + 1}</b>${rows[i + 1] ? `<svg preserveAspectRatio="none" viewBox="0 0 ${lanes.length} 1"><path d="M${at + 0.5} 0C${at + 0.5} .6 ${next + 0.5} .4 ${next + 0.5} 1" vector-effect="non-scaling-stroke"/></svg>` : ""}</div>`;
      li.append(text);
    });
    const head = document.createElement("div");
    head.className = "lane-names"; head.setAttribute("aria-hidden", "true"); head.style.setProperty("--lanes", lanes.length);
    head.innerHTML = lanes.map((k) => `<span data-lane="${k}">${LANES[k]}</span>`).join("");
    list.before(head);
  }
}
