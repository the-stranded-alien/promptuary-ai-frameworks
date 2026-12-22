// The only file that touches this browser's storage. Everything it keeps is small text.
export const APP_VERSION = "0.1";
export const RELEASES = [
  { version: "0.1", date: "2026-12-23", notes: ["Guides to Pydantic AI, LangChain, LangGraph and Temporal, with examples you can run", "The same task written four ways", "A simpler story, with sixteen offices you can break", "Search, themes, and a backup of your progress"] },
];
// Names are permanent: they hold people's progress. The first two are from before this was a Promptuary app.
export const KEYS = { read: "chapters-read", backend: "backend-address", theme: "ai-frameworks-theme", contrast: "ai-frameworks-contrast", backup: "ai-frameworks-last-backup" };

export const get = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
export function set(key, value) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); return true; } catch { return false; }
}

export function readLessons() {
  try { const list = JSON.parse(get(KEYS.read) || "[]"); return new Set(Array.isArray(list) ? list.filter((id) => typeof id === "string") : []); } catch { return new Set(); }
}
export function saveLessons(lessons) {
  const saved = set(KEYS.read, JSON.stringify([...lessons]));
  dispatchEvent(new Event("progress"));
  return saved;
}

export const makeBackup = () => JSON.stringify({
  app: "promptuary-ai-frameworks", version: 1, appVersion: APP_VERSION, createdAt: new Date().toISOString(), counts: { lessons: readLessons().size },
  lessons: [...readLessons()], settings: { theme: get(KEYS.theme), contrast: get(KEYS.contrast), backend: get(KEYS.backend) },
}, null, 1);

/** Checks a backup before anything changes. Throws an Error with words for the reader. */
export function openBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("This file isn’t a backup. Choose a file named promptuary-ai-frameworks-backup."); }
  if (data?.app !== "promptuary-ai-frameworks") throw new Error("This isn’t a backup from AI Frameworks.");
  if (!(data.version <= 1)) throw new Error("This backup is from a newer version of AI Frameworks. Reload the page and try again.");
  if (!Array.isArray(data.lessons)) throw new Error("This backup is damaged: the list of lessons is missing.");
  return { lessons: data.lessons.filter((id) => typeof id === "string" && /^[a-z-]{1,60}$/.test(id)), createdAt: data.createdAt };
}
