// <framework-chooser>: tick what is true, get a recommendation with reasons.
import { esc, NAMES } from "./util.js";
import { to } from "./kit/address.js";

const QUESTIONS = [
  ["agent", "A language model has to choose tools or steps by itself"],
  ["single", "A single model call would do, with no tools"],
  ["middleware", "My team already uses LangChain, or I want its middleware and integrations"],
  ["harness", "It works with files, commands or helper agents, or on long tasks"],
  ["graph", "The process has many branches, loops or parallel paths, and I want to see its state and rewind it"],
  ["pause", "It has to pause for a person"],
  ["crash", "It must finish by itself after a crash or a deploy"],
  ["long", "It can take hours, days or weeks"],
];
const CHAPTER = {
  pydantic_ai: "pydantic-ai", langchain: "langchain", langgraph: "langgraph", temporal: "temporal",
  "pydantic_ai+langgraph": "pydantic-langgraph", "pydantic_ai+temporal": "pydantic-temporal",
  "langchain+langgraph": "langchain-langgraph", "langchain+temporal": "langchain-temporal", "langgraph+temporal": "langgraph-temporal",
  "pydantic_ai+langgraph+temporal": "pydantic-langgraph-temporal", "langchain+langgraph+temporal": "langchain-langgraph-temporal",
};

export function recommend(has) {
  const picks = [], why = [];
  if (has.agent) {
    picks.push(has.middleware ? "langchain" : "pydantic_ai");
    why.push(has.middleware ? "LangChain runs your agent, because you want its ecosystem and middleware." : "Pydantic AI runs your agent, so the rest of your code receives checked, typed answers.");
  } else if (has.single) why.push("For one model call you can use the provider’s SDK. A small Pydantic AI agent is also fine if you want a typed answer.");
  if (has.harness) {
    if (!picks.length) picks.push("pydantic_ai");
    why.push(picks[0] === "langchain" ? "Deep Agents, from the same company, adds files, helpers and plans." : "The Pydantic AI Harness adds files, sandboxes, helpers, plans and memory. You need no second framework for that.");
  }
  const durable = has.crash || has.long;
  if (has.pause && !durable && !has.graph && picks.length) why.push(picks[0] === "langchain" ? "HumanInTheLoopMiddleware pauses the agent for a person. Add a checkpointer on disk." : "Mark the tool with requires_approval, and save the conversation until someone answers.");
  if (has.graph || (has.pause && !durable && !picks.length)) {
    picks.push("langgraph");
    why.push(has.graph ? "LangGraph makes the branches and loops visible, and holds the state of the process. For only a few branches, plain Python is easier." : "LangGraph can pause with interrupt() and save the case until someone answers. Remember to use a checkpointer on disk.");
  }
  if (durable) {
    picks.push("temporal");
    why.push(has.crash ? "Temporal continues the work on another Worker after a crash, without anyone resuming it." : "Temporal waits for days without keeping a process awake.");
    if (has.pause) why.push("The person’s answer arrives as a Temporal Signal, even if your Workers are down at that moment.");
    if (!has.graph) why.push("You did not ask for a graph, so ordinary Workflow code can hold the branches.");
  }
  return { picks, why };
}

export function defineChooser() {
  customElements.define("framework-chooser", class extends HTMLElement {
    connectedCallback() {
      this.innerHTML = `<div class="chooser"><fieldset><legend>In my project…</legend>${QUESTIONS.map(([id, text]) => `<label><input type="checkbox" id="q-${id}" value="${id}">${text}</label>`).join("")}</fieldset><div class="answer" role="status"></div></div>`;
      this.addEventListener("change", () => this.answer());
      this.answer();
    }
    answer() {
      const has = Object.fromEntries([...this.querySelectorAll("input:checked")].map((i) => [i.value, true]));
      const box = this.querySelector(".answer");
      if (!Object.keys(has).length) { box.innerHTML = "<h2>Plain Python</h2><p>If nothing here is true, you do not need any of these frameworks. That is a good result.</p>"; return; }
      const { picks, why } = recommend(has), chapter = CHAPTER[picks.join("+")];
      box.innerHTML = `<h2>${picks.length ? picks.map((p) => NAMES[p]).join(" + ") : "Plain Python"}</h2><ul>${why.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>${chapter ? `<p><a href="${to(chapter)}">See it in the story</a></p>` : ""}`;
    }
  });
}
