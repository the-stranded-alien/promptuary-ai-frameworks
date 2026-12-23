// The only file that touches this browser's storage. Everything it keeps is small text.
import { APP_VERSION, COURSE, KEYS } from "../config.js";

export const get = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
export function set(key, value) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); return true; } catch { return false; }
}

// How lessons are shown. The first choice of each is the default. The names are also in kit.css as [data-…].
export const READING = {
  text: [["inter", "Inter"], ["grotesk", "Space Grotesk"], ["atkinson", "Atkinson Hyperlegible"], ["serif", "Source Serif"], ["lora", "Lora"], ["system", "Your device’s font"]],
  code: [["jetbrains", "JetBrains Mono"], ["fira", "Fira Code"], ["source", "Source Code Pro"]],
  size: [["normal", "Normal"], ["small", "Small"], ["large", "Large"], ["larger", "Largest"]],
  spacing: [["normal", "Normal"], ["tight", "Tight"], ["loose", "Loose"]],
  width: [["normal", "Normal"], ["narrow", "Narrow"], ["wide", "Wide"]],
  justify: [["off", "Off"], ["on", "On"]],
};
export function readReading() {
  let saved = {};
  try { saved = JSON.parse(get(KEYS.reading) || "{}") || {}; } catch { /* damaged: use the defaults */ }
  return Object.fromEntries(Object.entries(READING).map(([k, choices]) => [k, choices.some(([id]) => id === saved[k]) ? saved[k] : choices[0][0]]));
}

/** Should things stand still? The reader's own choice wins, then the device's. */
export const still = () => { const chosen = get(KEYS.motion); return chosen ? chosen === "less" : matchMedia("(prefers-reduced-motion: reduce)").matches; };

/** The voice and the speed for reading aloud. */
export const RATES = [0.85, 1, 1.25, 1.5];
export function readSpeech() {
  let saved = {};
  try { saved = JSON.parse(get(KEYS.speech) || "{}") || {}; } catch { /* damaged: use the defaults */ }
  return { voice: typeof saved.voice === "string" ? saved.voice : "", rate: RATES.includes(saved.rate) ? saved.rate : 1 };
}

// --- progress ---

const ASIDE = `${KEYS.read}-unreadable`; // progress we could not read. It is never deleted by itself.
let unsaved = null; // progress this browser refused to store. It lasts until the page closes.

/** The lessons that are done, or null when what is stored cannot be read. */
function parse(raw) {
  try { const list = JSON.parse(raw || "[]"); return Array.isArray(list) ? new Set(list.filter((id) => typeof id === "string")) : null; } catch { return null; }
}
export const readLessons = () => (unsaved ? new Set(unsaved) : parse(get(KEYS.read)) ?? new Set());

export const isDamaged = () => !parse(get(KEYS.read));
/** Progress that could not be read, as text, or null. There can be more than one piece. */
export function unreadable() {
  const now = get(KEYS.read), kept = get(ASIDE);
  return [kept, parse(now) ? null : now].filter((x) => x !== null).join("\n") || null;
}
/** Moves a damaged list out of the way, so that saving never destroys it. False when that is not possible. */
function putAside() {
  const raw = get(KEYS.read);
  if (parse(raw)) return true;
  const kept = get(ASIDE);
  return kept?.split("\n").includes(raw) || set(ASIDE, kept === null ? raw : `${kept}\n${raw}`);
}
export function saveLessons(lessons) {
  const saved = putAside() && set(KEYS.read, JSON.stringify([...lessons]));
  unsaved = saved ? null : new Set(lessons);
  dispatchEvent(new Event("progress"));
  if (!saved) dispatchEvent(new Event("not-saved"));
  return saved;
}

// --- backup ---

export const makeBackup = () => JSON.stringify({
  app: COURSE.app, version: 1, appVersion: APP_VERSION, createdAt: new Date().toISOString(), counts: { lessons: readLessons().size },
  lessons: [...readLessons()], settings: { look: get(KEYS.look), theme: get(KEYS.theme), contrast: get(KEYS.contrast), motion: get(KEYS.motion), speech: readSpeech(), ...(KEYS.backend ? { backend: get(KEYS.backend) } : {}), reading: readReading() },
}, null, 1);

/** Checks a backup before anything changes. Throws an Error with words for the reader. */
export function openBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`This file isn’t a backup. Choose a file named ${COURSE.app}-backup.`); }
  if (data?.app !== COURSE.app) throw new Error(`This isn’t a backup from ${COURSE.called}.`);
  if (!(data.version <= 1)) throw new Error(`This backup is from a newer version of ${COURSE.called}. Reload the page and try again.`);
  if (!Array.isArray(data.lessons)) throw new Error("This backup is damaged: the list of lessons is missing.");
  return { lessons: data.lessons.filter((id) => typeof id === "string" && /^[a-z0-9-]{1,60}$/.test(id)), createdAt: data.createdAt };
}
