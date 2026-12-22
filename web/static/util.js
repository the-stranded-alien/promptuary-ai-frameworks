export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Replace markup only when it changed, so scroll position, focus and animation survive updates.
export function put(el, html) {
  if (el.shown !== html) { el.innerHTML = html; el.shown = html; return true; }
  return false;
}

export async function api(path, body) {
  if (!backend.connected) throw new Error("No backend connected");
  const response = await fetch(`${backend.base}/api/${path}`, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).detail || "The server did not answer");
  return response.json();
}

const TOKENS = /("""[\s\S]*?"""|'''[\s\S]*?''')|(#.*)|([fr]?"(?:\\.|[^"\\\n])*"|[fr]?'(?:\\.|[^'\\\n])*')|(^\s*@[\w.]+)|\b(and|as|async|await|break|class|continue|def|del|elif|else|except|False|finally|for|from|if|import|in|is|lambda|None|not|or|pass|raise|return|True|try|while|with|yield)\b|\b(\d+(?:\.\d+)?)\b/gm;
export function python(source) {
  let out = "", at = 0;
  for (const m of source.matchAll(TOKENS)) {
    const kind = m[1] ? "m" : m[2] ? "m" : m[3] ? "s" : m[4] ? "d" : m[5] ? "k" : "n";
    out += esc(source.slice(at, m.index)) + `<span class="${kind}">${esc(m[0])}</span>`;
    at = m.index + m[0].length;
  }
  return out + esc(source.slice(at));
}

export const NAMES = { pydantic_ai: "Pydantic AI", langchain: "LangChain", langgraph: "LangGraph", temporal: "Temporal", tool: "Tool", office: "Office", you: "You" };
export const backend = { connected: false, base: null };
export const live = { office: null, temporal: false, course: null };
