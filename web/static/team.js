// <team-builder>: switch frameworks on and off, and see who does each job and what a crash costs.
import { NAMES } from "./util.js";
import { to } from "./kit/address.js";

const ALL = ["pydantic_ai", "langchain", "langgraph", "temporal"], CLASS = { pydantic_ai: "p", langchain: "c", langgraph: "g", temporal: "t" };
const JOBS = [["think", "Think", "Talk to the model, run tools"], ["check", "Check", "Is the answer in the right shape?"], ["guard", "Guard", "Limits, privacy, permissions"], ["route", "Route", "What comes next?"], ["remember", "Remember", "Survive waiting and crashes"]];

/** Who owns each job, what happens after a crash, and what we think of the team. Exported for the tests. */
export function team(picked) {
  const has = Object.fromEntries(ALL.map((k) => [k, picked.includes(k)])), P = has.pydantic_ai, C = has.langchain, G = has.langgraph, T = has.temporal, both = ["pydantic_ai", "langchain"];
  const jobs = {
    think: P && C ? [both, "Give each a task of its own"] : P ? [["pydantic_ai"]] : C ? [["langchain"]] : [[], "Nobody. Call the model yourself, or use no AI"],
    check: P ? [["pydantic_ai"]] : C ? [["langchain"], "With response_format"] : [[], "Your own code"],
    guard: P && C ? [both, "Each guards its own agent"] : C ? [["langchain"]] : P ? [["pydantic_ai"], "Limits, guardrails, approval"] : [[], "Your own code"],
    route: G ? [["langgraph"]] : T ? [["temporal"], "With if and while in the Workflow"] : P ? [["pydantic_ai"], "Your own Python, helpers or Pydantic Graph"] : [[], "Your own Python"],
    remember: T ? [["temporal"], G || C ? "So add no second database for checkpoints" : ""] : G ? [["langgraph"], "With a checkpointer on disk"] : P ? [["pydantic_ai"], "If you save the conversation and the steps"] : C ? [["langchain"], "The conversation, with a checkpointer"] : [[], "Nobody"],
  };
  const crash = T ? `It continues by itself. ${P ? "Repeated: as little as one model call." : C ? "Repeated: the whole agent run, because it is one Activity." : G ? "Repeated: the one box that was not finished." : "Repeated: the one Activity that was not finished."}`
    : G ? `The case is saved, but you have to continue it. Repeated: the whole box${P || C ? ", with every model call in it" : ""}.`
    : P ? "With StepPersistence, the finished steps are saved, and you have to continue the run. Without it, you start again."
    : C ? "The conversation is saved if you added a checkpointer. You have to continue it." : "Everything in memory is gone. You start again.";
  const count = picked.length;
  const verdict = !count ? "Plain Python. Right for more projects than you would think." : count === 4 ? "Every job has a specialist. Best for learning. Most products need fewer." : P && C && count === 2 ? "Both do the same job. Only sensible to borrow a tool, or while you move from one to the other." : P && C ? "Two agent frameworks. You need a reason for the second one." : count === 3 ? "Strong, for long processes with real branches. If you can read the process from top to bottom, leave LangGraph out." : G && T ? "A visible process that finishes by itself. No agent in it yet." : T && count === 2 ? P ? "Our first choice for work that must be finished. Strong, and still simple." : "A strong and simple team for work that must be finished." : G && count === 2 ? P ? "For a process whose state you want to see and rewind. For a pause or a helper, Pydantic AI alone is enough." : "Good for a process with branches and pauses, when someone is there to continue it." : T ? "Any long job, with or without AI." : G ? "A process with branches and pauses." : P ? "One agent, with a whole harness if you need it. The right place to start, and often enough." : "One agent. A good place to start, above all if you work with many documents.";
  return { jobs, crash, verdict };
}
export const TEAM_PAGE = {
  pydantic_ai: "pydantic-ai", langchain: "langchain", langgraph: "langgraph", temporal: "temporal", "pydantic_ai+langchain": "pydantic-langchain", "pydantic_ai+langgraph": "pydantic-langgraph", "pydantic_ai+temporal": "pydantic-temporal", "langchain+langgraph": "langchain-langgraph", "langchain+temporal": "langchain-temporal", "langgraph+temporal": "langgraph-temporal",
  "pydantic_ai+langchain+langgraph": "pydantic-langchain-langgraph", "pydantic_ai+langchain+temporal": "pydantic-langchain-temporal", "pydantic_ai+langgraph+temporal": "pydantic-langgraph-temporal", "langchain+langgraph+temporal": "langchain-langgraph-temporal", "pydantic_ai+langchain+langgraph+temporal": "all-four",
};

export class TeamBuilder extends HTMLElement {
  connectedCallback() {
    if (this.picked) return;
    this.picked = new Set((this.getAttribute("start") || "pydantic_ai temporal").split(" "));
    this.innerHTML = `<header><b>Build a team</b></header><div class="team-pick" role="group" aria-label="Frameworks in the team">${ALL.map((k) => `<button data-k="${k}" style="--c:var(--${k})">${NAMES[k]}</button>`).join("")}</div><div class="team-out" role="status"></div>`;
    this.addEventListener("click", (e) => {
      const key = e.target.closest("[data-k]")?.dataset.k;
      if (!key) return;
      if (!this.picked.delete(key)) this.picked.add(key);
      this.draw();
    });
    this.draw();
  }
  draw() {
    const picked = ALL.filter((k) => this.picked.has(k)), { jobs, crash, verdict } = team(picked), page = TEAM_PAGE[picked.join("+")];
    this.querySelectorAll("[data-k]").forEach((b) => b.setAttribute("aria-pressed", this.picked.has(b.dataset.k)));
    this.querySelector(".team-out").innerHTML = `<ul class="jobs">${JOBS.map(([key, name, what]) => { const [owners, note] = jobs[key]; return `<li><div><b>${name}</b><small>${what}</small></div><div>${owners.map((o) => `<span class="tag ${CLASS[o]}">${NAMES[o]}</span>`).join(" ")}${note ? `<small>${note}</small>` : ""}</div></li>`; }).join("")}</ul>
      <p><b>If the computer dies:</b> ${crash}</p><p><b>Our view:</b> ${verdict}</p>${page ? `<p><a href="${to(page)}">See this team at work in the story</a></p>` : ""}`;
  }
}
