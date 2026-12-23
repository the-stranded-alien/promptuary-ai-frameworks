// Turns every <ol class="trace"> into lanes, one for each framework, so you see who has the work.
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
