// <live-chart name="…" heading="…">: a chart with sliders. Every number is worked out here, from the rule the text explains.
import { esc } from "./util.js";

const n = (value) => Math.round(value).toLocaleString("en-GB");
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** Framework colours, as real values: ECharts cannot read var(). */
const colour = (name) => { const probe = document.createElement("i"); probe.style.color = `var(--${name})`; document.body.append(probe); const value = getComputedStyle(probe).color; probe.remove(); return value; };
const seconds = (s) => (s < 90 ? `${+s.toFixed(1)} s` : s < 5400 ? `${+(s / 60).toFixed(1)} min` : `${+(s / 3600).toFixed(1)} h`);
const bars = (names, values, colours, unit) => ({
  grid: { left: 8, right: 56, top: 8, bottom: 8, containLabel: true },
  xAxis: { type: "value", minInterval: 1, axisLabel: { formatter: (v) => n(v) } },
  yAxis: { type: "category", inverse: true, data: names, axisLabel: { width: 150, overflow: "break", color: css("--text-1") } },
  tooltip: { trigger: "item", valueFormatter: (v) => `${n(v)} ${unit}` },
  series: [{ type: "bar", data: values.map((value, i) => ({ value, itemStyle: { color: colours[i], borderColor: css("--ink-line"), borderWidth: 2, borderRadius: 0 } })), barMaxWidth: 30, label: { show: true, position: "right", color: css("--text-1"), fontWeight: 700, formatter: ({ value }) => n(value) } }],
});

export const CHARTS = {
  // Each turn sends the whole conversation again: k turns read m + 2m + … + km tokens.
  tokens: {
    height: 300,
    sliders: [["turns", "Turns", 1, 30, 10], ["size", "New tokens in each turn", 50, 1000, 300, 50]],
    draw({ turns, size }) {
      const steps = Array.from({ length: turns }, (_, i) => i + 1), sent = steps.map((k) => k * size), total = steps.map((k) => (size * k * (k + 1)) / 2);
      return {
        option: {
          legend: { top: 0, data: ["Sent in this turn", "Sent so far"] }, tooltip: { trigger: "axis", valueFormatter: (v) => `${n(v)} tokens` },
          grid: { left: 8, right: 16, top: 40, bottom: 28, containLabel: true },
          xAxis: { type: "category", data: steps, name: "Turn", nameLocation: "middle", nameGap: 28 }, yAxis: { type: "value", axisLabel: { formatter: (v) => n(v) } },
          series: [{ name: "Sent in this turn", type: "bar", data: sent, itemStyle: { color: css("--pr-amber"), borderColor: css("--ink-line"), borderWidth: 1.5, borderRadius: 0 } }, { name: "Sent so far", type: "line", smooth: false, symbolSize: 7, showSymbol: turns < 16, data: total, itemStyle: { color: colour("langchain") }, lineStyle: { width: 3 } }],
        },
        says: `After ${turns} ${turns === 1 ? "turn" : "turns"}, the conversation holds ${n(turns * size)} tokens, but the model has read ${n(total.at(-1))}. ${turns > 3 ? `That is ${(total.at(-1) / (turns * size)).toFixed(1)} times as many.` : "Add turns to see the difference grow."}`,
      };
    },
  },
  // An agent run of `calls` model calls dies while it makes call `dies`. How many calls are paid for in the end?
  crash: {
    height: 260,
    sliders: [["calls", "Model calls in the run", 2, 30, 12], ["dies", "The computer dies during call", 1, 30, 10]],
    draw({ calls, dies }) {
      const at = Math.min(dies, calls), again = at + calls;
      const rows = [["Agent alone, started again by you", again, "text-4"], ["Agent in a LangGraph node, continued by you", again, "langgraph"], ["Agent in one Temporal Activity", again, "temporal"], ["Pydantic AI + Temporal, call by call", calls + 1, "temporal"]];
      return { option: bars(rows.map((r) => r[0]), rows.map((r) => r[1]), rows.map((r) => colour(r[2])), "model calls"), says: `The computer dies during call ${at} of ${calls}. With one record for the whole run, you pay for ${again} calls. With one record per call, you pay for ${calls + 1}: only the interrupted call is made twice.` };
    },
  },
  // Temporal's defaults: first pause 1 second, doubled each time, at most 100 times the first pause.
  backoff: {
    height: 300,
    sliders: [["first", "First pause, in seconds", 1, 30, 1], ["times", "Each pause is longer by (coefficient)", 1, 4, 2, 0.5], ["tries", "Attempts", 2, 15, 9]],
    draw({ first, times, tries }) {
      const pauses = Array.from({ length: tries - 1 }, (_, i) => Math.min(first * times ** i, first * 100)), whole = pauses.reduce((a, b) => a + b, 0);
      return {
        option: {
          tooltip: { trigger: "axis", valueFormatter: seconds }, grid: { left: 8, right: 16, top: 16, bottom: 28, containLabel: true },
          xAxis: { type: "category", data: pauses.map((_, i) => i + 2), name: "Attempt", nameLocation: "middle", nameGap: 28 }, yAxis: { type: "value", axisLabel: { formatter: seconds } },
          series: [{ name: "Pause before it", type: "bar", data: pauses, barMaxWidth: 46, itemStyle: { color: colour("temporal"), borderColor: css("--ink-line"), borderWidth: 2, borderRadius: 0 } }],
        },
        says: `${tries} attempts, with ${seconds(whole)} of waiting between the first and the last. ${pauses.at(-1) === first * 100 ? `No pause is longer than ${seconds(first * 100)}, which is 100 times the first one.` : `The last pause is ${seconds(pauses.at(-1))}.`}`,
      };
    },
  },
  // Retries inside retries multiply.
  retries: {
    height: 210,
    sliders: [["sdk", "Tries in the provider’s client", 1, 5, 3], ["agent", "Tries in the agent framework", 1, 5, 3], ["outer", "Tries around it (LangGraph or Temporal)", 1, 5, 3]],
    draw({ sdk, agent, outer }) {
      return { option: bars(["Client only", "Client × agent", "Client × agent × outer layer"], [sdk, sdk * agent, sdk * agent * outer], [css("--pr-amber"), colour("langchain"), colour("temporal")], "calls"), says: `One request that keeps failing is sent up to ${sdk * agent * outer} times: ${sdk} × ${agent} × ${outer}.` };
    },
  },
  // Three lookups, one after another or in one super-step.
  parallel: {
    height: 200,
    sliders: [["a", "Check stock, in seconds", 1, 10, 3], ["b", "Check payment", 1, 10, 5], ["c", "Check address", 1, 10, 2]],
    draw({ a, b, c }) {
      return { option: bars(["One after another", "At the same time"], [a + b + c, Math.max(a, b, c)], [css("--pr-amber"), colour("langgraph")], "seconds"), says: `One after another takes ${a + b + c} seconds. At the same time takes ${Math.max(a, b, c)}, as long as the slowest one.` };
    },
  },
  // Drawn by hand, to explain the idea. The positions are not measured.
  meaning: {
    height: 320,
    choices: ["The customer asks", [["Can I send a book back for a refund?", 1.6, 0.35], ["How many days does delivery take?", 0.3, 1.7], ["Is my gift card still valid?", 0.2, 0.15]]],
    draw({ choice }) {
      const docs = [["returns.md", 1.9, 0.6], ["delivery.md", 0.1, 1.95], ["gifts.md", 0.12, 0.45]], [text, x, y] = this.choices[1][choice];
      const nearest = docs.toSorted((p, q) => Math.hypot(p[1] - x, p[2] - y) - Math.hypot(q[1] - x, q[2] - y))[0], label = { show: true, position: "top", color: css("--text-1"), fontWeight: 700 };
      const axis = (name, gap) => ({ type: "value", min: 0, max: 2.4, name, nameLocation: "middle", nameGap: gap, axisLabel: { show: false } });
      return {
        option: {
          grid: { left: 36, right: 24, top: 24, bottom: 36 }, xAxis: axis("More about returns →", 14), yAxis: axis("More about time →", 14), tooltip: { show: false },
          series: [
            { type: "line", showSymbol: false, smooth: false, silent: true, data: [[x, y], [nearest[1], nearest[2]]], lineStyle: { type: "dashed", width: 2.5, color: css("--ink-line") } },
            { type: "scatter", symbolSize: 26, data: docs.map((d) => ({ value: [d[1], d[2]], itemStyle: { opacity: 1, color: d === nearest ? css("--pr-amber") : css("--surface-3"), borderColor: css("--ink-line"), borderWidth: 2 }, label: { ...label, formatter: d[0] } })) },
            { type: "scatter", symbol: "diamond", symbolSize: 28, data: [[x, y]], itemStyle: { opacity: 1, color: colour("langchain"), borderColor: css("--ink-line"), borderWidth: 2 }, label: { ...label, position: "right", formatter: "question" } }],
        },
        says: `“${text}” lands nearest to ${nearest[0]}, so that piece is given to the model. This map is simplified: a real one has hundreds of directions, not two.`,
      };
    },
  },
};

let made = 0;
export class LiveChart extends HTMLElement {
  connectedCallback() {
    if (this.spec) return;
    const spec = (this.spec = CHARTS[this.getAttribute("name")]), id = `chart-${++made}`, heading = esc(this.getAttribute("heading"));
    this.values = { choice: 0, ...Object.fromEntries((spec.sliders || []).map(([key, , , , start]) => [key, start])) };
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
    this.seen = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting || this.loading) return;
      this.loading = true; this.seen.disconnect();
      const { init } = await import("./vendor/charts.js").catch(() => ({}));
      if (!init) { this.querySelector(".canvas").hidden = true; return; } // the sentence below still tells the result
      this.start = () => { if (!this.isConnected) return; this.chart?.dispose(); this.chart = init(this.querySelector(".canvas"), document.documentElement.classList.contains("dark") ? "promptuary-dark" : "promptuary", { renderer: "svg" }); this.draw(); };
      this.start();
      this.look = new MutationObserver(this.start); this.look.observe(document.documentElement, { attributeFilter: ["class"] });
      this.size = new ResizeObserver(() => this.chart?.resize()); this.size.observe(this.querySelector(".canvas"));
    }, { rootMargin: "300px" });
    this.seen.observe(this);
  }
  disconnectedCallback() { this.seen?.disconnect(); this.look?.disconnect(); this.size?.disconnect(); this.chart?.dispose(); this.chart = null; }
  draw() {
    const { option, says } = this.spec.draw(this.values);
    this.querySelector(".says").textContent = says;
    this.chart?.setOption({ ...option, animation: !matchMedia("(prefers-reduced-motion: reduce)").matches, animationDuration: 300, animationDurationUpdate: 200, textStyle: { fontFamily: getComputedStyle(this).fontFamily } }, { notMerge: !!this.spec.choices });
  }
}
