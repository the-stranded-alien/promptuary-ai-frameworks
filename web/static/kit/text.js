// Small functions for text. No page is needed, so the build and the tests use them too.
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Without capitals and accents, for comparing. */
export const plain = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export const slug = (text) => plain(text).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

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

/** Lessons whose address or name is close to what somebody typed. */
export function near(path, pages) {
  const parts = slug(path.replace(/\.html?$/, "")).split("-").filter((w) => w.length > 2);
  return pages.map((p) => ({ p, score: parts.filter((w) => `${p.id}-${slug(p.name)}`.split("-").some((x) => x.startsWith(w.slice(0, 5)))).length })).filter((x) => x.score).sort((a, b) => b.score - a.score).slice(0, 5).map((x) => x.p);
}
