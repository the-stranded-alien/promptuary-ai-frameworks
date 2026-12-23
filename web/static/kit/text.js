// Small functions for text. No page is needed, so the build and the tests use them too.
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Without capitals and accents, for comparing. */
export const plain = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export const slug = (text) => plain(text).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// --- practice: names for a word and a question that stay the same when others are added or moved ---

export const cardOf = ([word]) => `w:${slug(word) || short(word)}`;
export const questionOf = ({ lesson, q }) => `q:${lesson}:${short(plain(q.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim())}`;
function short(text) { let h = 5381; for (const c of text) h = (Math.imul(h, 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); }

// --- search ---

/** One entry for each section of each page. `all` is search.json: [page id, heading, text]. */
export function makeIndex(all, pages) {
  const byId = new Map(pages.map((p) => [p.id, p]));
  return all.filter(([id]) => byId.has(id)).map(([id, heading, text]) => { const page = byId.get(id); return { page, heading, text, find: plain(`${page.name} ${page.group.title}`), findHeading: plain(heading), findText: plain(text) }; });
}
/** Every word must be there. A heading counts most, then the name of the lesson, then the text. */
export function rank(entries, query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return entries.map((e) => {
    let score = 0;
    for (const w of words) {
      const s = (e.findHeading.includes(w) ? 6 : 0) + (e.find.includes(w) ? (e.heading ? 2 : 7) : 0) + (e.findText.includes(w) ? 1 : 0);
      if (!s) return null;
      score += s;
    }
    return { ...e, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 12);
}
export function snippet(entry, query) {
  const word = plain(query).split(/\s+/)[0], text = entry.text.trim(), near = Math.max(0, plain(text).indexOf(word) - 40), at = near && text.indexOf(" ", near) + 1;
  return `${at ? "…" : ""}${text.slice(at, at + 110)}…`;
}

/** The text, safe for a page, with every word of the search marked. */
export function mark(text, query) {
  const words = plain(query).split(/\s+/).filter((w) => w.length > 1).sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), low = plain(text);
  if (!words.length || low.length !== text.length) return esc(text); // an accent can make the two differ in length
  let out = "", end = 0;
  for (const m of low.matchAll(new RegExp(words.join("|"), "g"))) { out += `${esc(text.slice(end, m.index))}<mark>${esc(text.slice(m.index, m.index + m[0].length))}</mark>`; end = m.index + m[0].length; }
  return out + esc(text.slice(end));
}
/** Things to do and to open: every word begins a word of the name, or of the words that also fit. Whole words of the name count more: they come before the lessons. */
export function match(things, query, most = 4) {
  const words = plain(query).split(/\s+/).filter(Boolean), flat = (text) => ` ${plain(text).replace(/[^\p{L}\p{N}]+/gu, " ")} `, starts = (text, w) => flat(text).includes(` ${w}`), whole = (text, w) => flat(text).includes(` ${w} `);
  if (plain(query).trim().length < 2) return [];
  return things.map((t) => ({ t, score: words.every((w) => whole(t.name, w)) ? 3 : words.every((w) => starts(t.name, w)) ? 2 : words.every((w) => starts(`${t.name} ${t.also ?? ""}`, w)) ? 1 : 0 })).filter((x) => x.score).sort((a, b) => b.score - a.score).slice(0, most).map((x) => ({ ...x.t, exact: x.score === 3 }));
}

/** Lessons whose address or name is close to what somebody typed. */
export function near(path, pages) {
  const parts = slug(path.replace(/\.html?$/, "")).split("-").filter((w) => w.length > 2);
  return pages.map((p) => ({ p, score: parts.filter((w) => `${p.id}-${slug(p.name)}`.split("-").some((x) => x.startsWith(w.slice(0, 5)))).length })).filter((x) => x.score).sort((a, b) => b.score - a.score).slice(0, 5).map((x) => x.p);
}
