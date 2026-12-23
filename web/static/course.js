// The list in chapters.js, in the form the kit reads.
import { CHECKED, GROUPS, PAGES } from "./chapters.js";

const OWN = { "pydantic-ai": "pydantic_ai", langchain: "langchain", langgraph: "langgraph", temporalio: "temporal", "pydantic-ai-harness": "pydantic_ai" }; // package → colour
for (const group of GROUPS) Object.assign(group, { id: group.title, colour: OWN[group.guide], story: !!group.part });

export { CHECKED, GROUPS, PAGES };
