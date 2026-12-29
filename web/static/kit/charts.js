// <live-chart name="…" heading="…">: a chart with sliders. Every number is worked out here, from the rule the text explains.
import { CHARTS } from "../chart-list.js";
import { esc } from "./text.js";
import { still } from "./saved.js";

/** Where the sliders and choices stand before anybody moves them. */
export const valuesOf = (spec) => ({ choice: 0, ...Object.fromEntries((spec.sliders || []).map(([key, , , , start]) => [key, start])) });

let made = 0;
export class LiveChart extends HTMLElement {
  connectedCallback() {
    if (this.spec) return;
    const spec = (this.spec = CHARTS[this.getAttribute("name")]), id = `chart-${++made}`, heading = esc(this.getAttribute("heading"));
    this.values = valuesOf(spec);
    this.innerHTML = `<header><b>${heading}</b></header>
      ${spec.sliders ? `<div class="sliders">${spec.sliders.map(([key, label, min, max, start, step = 1]) => `<label for="${id}-${key}"><span>${esc(label)} <output>${start}</output></span><input type="range" id="${id}-${key}" name="${key}" min="${min}" max="${max}" step="${step}" value="${start}"></label>`).join("")}</div>` : ""}
      ${spec.choices ? `<fieldset class="choices"><legend>${esc(spec.choices[0])}</legend>${spec.choices[1].map(([text], i) => `<label class="choice"><input type="radio" name="${id}" value="${i}" ${i ? "" : "checked"}>${esc(text)}</label>`).join("")}</fieldset>` : ""}
      <div class="canvas" style="height:${spec.height}px" role="img" aria-label="Chart: ${heading}. The text below says what it shows."></div><p class="says" role="status"></p>`;
    this.addEventListener("input", (e) => {
      if (e.target.type === "radio") this.values.choice = +e.target.value;
      else { this.values[e.target.name] = +e.target.value; e.target.closest("label").querySelector("output").textContent = e.target.value; }
      this.draw();
    });
    this.draw();
    // ECharts is only fetched when a chart comes near the screen.
    this.seen = new IntersectionObserver(async (entries) => {
      if (!entries.at(-1).isIntersecting || this.loading) return; // the last one is the newest: several can come at once
      this.loading = true; this.seen.disconnect();
      const { init } = await import("../vendor/charts.js").catch(() => ({}));
      if (!init) { this.querySelector(".canvas").hidden = true; return; } // the sentence below still tells the result
      this.start = () => { if (!this.isConnected) return; this.chart?.dispose(); this.chart = init(this.querySelector(".canvas"), document.documentElement.classList.contains("dark") ? "promptuary-dark" : "promptuary", { renderer: "svg" }); this.draw(); };
      this.start();
      this.look = new MutationObserver(this.start); this.look.observe(document.documentElement, { attributeFilter: ["class", "data-look"] });
      this.size = new ResizeObserver(() => this.chart?.resize()); this.size.observe(this.querySelector(".canvas"));
    }, { rootMargin: "300px" });
    this.seen.observe(this);
  }
  disconnectedCallback() { this.seen?.disconnect(); this.look?.disconnect(); this.size?.disconnect(); this.chart?.dispose(); this.chart = null; }
  draw() {
    const { option, says } = this.spec.draw(this.values);
    this.querySelector(".says").textContent = says;
    this.chart?.setOption({ ...option, animation: !still(), animationDuration: 300, animationDurationUpdate: 200, textStyle: { fontFamily: getComputedStyle(this).fontFamily } }, { notMerge: !!this.spec.choices });
  }
}
