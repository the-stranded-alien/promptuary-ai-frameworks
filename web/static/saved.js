// The only file that touches this browser's storage. Everything it keeps is small text.
export const APP_VERSION = "0.5.1";
export const RELEASES = [
  { version: "0.5.1", date: "2026-12-23", notes: ["A link to the course now shows a picture when you share it"] },
  { version: "0.5", date: "2026-12-23", notes: ["Four long pages, one for each framework, with every feature in its official docs", "Build a harness: five new lessons with files, helpers, memory, rules and saved steps", "Pydantic AI is explained as it is today: often enough on its own", "The advice for choosing and combining frameworks is new"] },
  { version: "0.4", date: "2026-12-23", notes: ["Drawings you can play or step through, for every difficult idea", "Charts with sliders: tokens, retries, crashes and more", "Build a team of frameworks, and see who does what", "New lessons: six shapes of AI work, a complete project, and all the words"] },
  { version: "0.3", date: "2026-12-23", notes: ["New pages for beginners: each framework in plain words", "Who does what when you use two, three or four together", "Detailed setup steps, and a tour of the Temporal Web UI", "Wider lessons, with On this page at the right edge"] },
  { version: "0.2", date: "2026-12-23", notes: ["A new look: thick lines, flat colours and hard shadows", "Choose the text font, the code font, the size and the line spacing in Settings", "Start here now offers the next lesson you haven’t read", "The side list shows how far you are, and lessons show the section you are in"] },
  { version: "0.1", date: "2026-12-23", notes: ["Guides to Pydantic AI, LangChain, LangGraph and Temporal, with examples you can run", "The same task written four ways", "A simpler story, with sixteen offices you can break", "Search, themes, and a backup of your progress"] },
];
// Names are permanent: they hold people's progress. The first two are from before this was a Promptuary app.
export const KEYS = { read: "chapters-read", backend: "backend-address", theme: "ai-frameworks-theme", contrast: "ai-frameworks-contrast", backup: "ai-frameworks-last-backup", reading: "ai-frameworks-reading" };

export const get = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
export function set(key, value) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); return true; } catch { return false; }
}

// How lessons are shown. The first choice of each is the default. The names are also in style.css as [data-…].
export const READING = {
  text: [["inter", "Inter"], ["grotesk", "Space Grotesk"], ["atkinson", "Atkinson Hyperlegible"], ["serif", "Source Serif"], ["lora", "Lora"], ["system", "Your device’s font"]],
  code: [["jetbrains", "JetBrains Mono"], ["fira", "Fira Code"], ["source", "Source Code Pro"]],
  size: [["normal", "Normal"], ["small", "Small"], ["large", "Large"], ["larger", "Largest"]],
  spacing: [["normal", "Normal"], ["tight", "Tight"], ["loose", "Loose"]],
};
export function readReading() {
  let saved = {};
  try { saved = JSON.parse(get(KEYS.reading) || "{}") || {}; } catch { /* damaged: use the defaults */ }
  return Object.fromEntries(Object.entries(READING).map(([k, choices]) => [k, choices.some(([id]) => id === saved[k]) ? saved[k] : choices[0][0]]));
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
  lessons: [...readLessons()], settings: { theme: get(KEYS.theme), contrast: get(KEYS.contrast), backend: get(KEYS.backend), reading: readReading() },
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
