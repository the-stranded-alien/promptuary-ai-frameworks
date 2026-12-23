// The address of each lesson, such as /raft/. The course can live in any folder: everything counts from where the kit is.
import { PAGES } from "../course.js";

export const ROOT = new URL("../", import.meta.url);
// Addresses in the page itself are relative. They must not follow when the address of the lesson changes.
document.querySelectorAll('link:not([rel=stylesheet]), .lockup').forEach((e) => { const { href } = e; e.href = href; });

const known = (id) => id === "library" || PAGES.some((p) => p.id === id);

/** The address of a lesson, or of one section of it. The first page has the address of the course. */
export const to = (id, section) => `${ROOT.pathname}${id === "welcome" ? "" : `${id}/`}${section ? `#${section}` : ""}`;

/** The address to share, also from a copy on your own computer. */
export const publicAddress = (id) => new URL(id === "welcome" ? "/" : `/${id}/`, document.querySelector("link[rel=canonical]").href).href;

/** Which lesson and section an address means, or null when it is not one of ours. */
export function read(address) {
  const { origin, pathname, hash } = new URL(address, location.href);
  if (origin !== ROOT.origin || !pathname.startsWith(ROOT.pathname)) return null;
  const id = pathname.slice(ROOT.pathname.length).replace(/index\.html$/, "").replace(/\/$/, ""), part = decodeURIComponent(hash.slice(1));
  // Until version 0.6 every lesson was /#raft or /#raft/how-it-works. Those links work for ever.
  if (!id && known(part.split("/")[0])) { const [old, section] = part.split("/"); return { id: old, section, old: true }; }
  return !id || known(id) ? { id: id || "welcome", section: part } : null;
}

/** Opens a lesson without loading the page again. lessons.js listens. */
export function go(id, section) {
  history.pushState(null, "", to(id, section));
  dispatchEvent(new Event("address"));
}
