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

/** How slides are shown and downloaded: their own theme, notes below each page of a PDF, one slide for each step of a drawing, and `plain`: without the logo and the name Promptuary. */
export const SLIDE_THEMES = ["light", "dark", "sepia"];
export function readSlides() {
  let saved = {};
  try { saved = JSON.parse(get(KEYS.slides) || "{}") || {}; } catch { /* damaged: use the defaults */ }
  return { theme: SLIDE_THEMES.includes(saved.theme) ? saved.theme : "light", notes: saved.notes === true, steps: saved.steps === true, plain: saved.plain === true };
}

// --- progress ---
// Two things are kept: the lessons that are done (KEYS.read, a list, as it always was) and the library
// (KEYS.library): saved lessons, and what you opened with how far you got.

const ASIDE = (key) => `${key}-unreadable`; // data we could not read. It is never deleted by itself.
const unsaved = new Map(); // data this browser refused to store. It lasts until the page closes.
const isId = (id) => typeof id === "string" && /^[a-z0-9-]{1,60}$/.test(id);
const HISTORY_MAX = 200;

/** The lessons that are done, or null when what is stored cannot be read. */
function parseLessons(raw) {
  try { const list = JSON.parse(raw || "[]"); return Array.isArray(list) ? new Set(list.filter((id) => typeof id === "string")) : null; } catch { return null; }
}
/** Keeps what is usable. One bad item doesn't hide the others. */
function cleanLibrary(data) {
  const history = (Array.isArray(data.history) ? data.history : []).filter((h) => isId(h?.id)).map((h) => ({ id: h.id, progress: Math.min(100, Math.max(0, Math.round(Number(h.progress)) || 0)), at: Number(h.at) || 0 }));
  return { saved: Array.isArray(data.saved) ? [...new Set(data.saved.filter(isId))] : [], history };
}
function parseLibrary(raw) {
  try { const data = JSON.parse(raw || "{}"); return data && typeof data === "object" && !Array.isArray(data) ? cleanLibrary(data) : null; } catch { return null; }
}
// The cards and questions that come back (KEYS.cards): [{ id, step, due, at }]. They have their own name, so that a page
// that is still open from an older version, which doesn't know them, can't lose them.
const cleanCards = (list) => [...new Map(list.filter((c) => typeof c?.id === "string" && /^[wq]:[a-z0-9:-]{1,120}$/.test(c.id)).map((c) => [c.id, { id: c.id, step: Math.min(DAYS.length, Math.max(0, Math.trunc(Number(c.step)) || 0)), due: Number(c.due) || 0, at: Number(c.at) || 0 }])).values()];
function parseCards(raw) { try { const list = JSON.parse(raw || "[]"); return Array.isArray(list) ? cleanCards(list) : null; } catch { return null; } }
const STORES = [[KEYS.read, parseLessons], [KEYS.library, parseLibrary], [KEYS.cards, parseCards]];

/** After how many days something comes back. Known at every step, it is learned. */
export const DAYS = [1, 3, 7, 16, 35];
export const readCards = () => structuredClone(unsaved.get(KEYS.cards) ?? parseCards(get(KEYS.cards)) ?? []);
export const saveCards = (cards) => store(KEYS.cards, cards, JSON.stringify(cards));
export const isDue = (card, now = Date.now()) => card.step < DAYS.length && card.due <= now;
const daysOn = (days, now) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); return d.getTime(); }; // from midnight, so "tomorrow" is tomorrow morning
/** What becomes of a card after an answer. Not known: again tomorrow. Known when it was due: a longer wait. Known too early: no change. */
export function answered(card, id, known, now = Date.now()) {
  if (!known) return { id, step: 0, due: daysOn(DAYS[0], now), at: now };
  if (!card) return { id, step: 0, due: daysOn(DAYS[0], now), at: now };
  if (!isDue(card, now)) return card;
  const step = card.step + 1;
  return { id, step, due: step < DAYS.length ? daysOn(DAYS[step], now) : 0, at: now };
}
/** Notes an answer. With `onlyMissed`, something that was right and never missed before is not kept. */
export function answer(id, known, onlyMissed) {
  const cards = readCards(), i = cards.findIndex((c) => c.id === id);
  if (i < 0 && known && onlyMissed) return;
  const next = answered(cards[i], id, known);
  saveCards(i < 0 ? [...cards, next] : cards.with(i, next));
}

export const readLessons = () => (unsaved.has(KEYS.read) ? new Set(unsaved.get(KEYS.read)) : parseLessons(get(KEYS.read)) ?? new Set());
export const readLibrary = () => structuredClone(unsaved.get(KEYS.library) ?? parseLibrary(get(KEYS.library)) ?? { saved: [], history: [] });

export const isDamaged = () => STORES.some(([key, parse]) => !parse(get(key)));
/** Data that could not be read, as text, or null. There can be more than one piece. */
export const unreadable = () => STORES.flatMap(([key, parse]) => { const now = get(key); return [get(ASIDE(key)), parse(now) ? null : now]; }).filter((x) => x !== null).join("\n") || null;
/** Moves damaged data out of the way, so that saving never destroys it. False when that is not possible. */
function putAside(key) {
  const raw = get(key), kept = get(ASIDE(key));
  if (STORES.find((s) => s[0] === key)[1](raw)) return true;
  return kept?.split("\n").includes(raw) || set(ASIDE(key), kept === null ? raw : `${kept}\n${raw}`);
}
function store(key, value, text, quiet) {
  const saved = putAside(key) && set(key, text);
  if (saved) unsaved.delete(key); else unsaved.set(key, value);
  if (!quiet) dispatchEvent(new Event("progress"));
  if (!saved) dispatchEvent(new Event("not-saved"));
  return saved;
}
export const saveLessons = (lessons) => store(KEYS.read, new Set(lessons), JSON.stringify([...lessons]));
export const saveLibrary = (library, quiet) => store(KEYS.library, library, JSON.stringify(library), quiet);

export const isRemembering = () => get(KEYS.remember) !== "off";
/** Remembers that a lesson was opened, and the furthest point reached in it. */
export function recordProgress(id, progress) {
  if (!isRemembering()) return;
  const { saved, history } = readLibrary(), before = history.find((h) => h.id === id);
  saveLibrary({ saved, history: [{ id, progress: Math.min(100, Math.max(before?.progress ?? 0, Math.round(progress))), at: Date.now() }, ...history.filter((h) => h !== before)].slice(0, HISTORY_MAX) }, true);
}

// --- backup ---

/** The settings a backup holds, by name. The address of your backend is not one: a file must not decide what a page connects to. */
const SETTINGS = {
  look: (v) => v === "bold" || v === "calm", theme: (v) => ["light", "dark", "sepia"].includes(v), contrast: (v) => v === "high" || v === "normal", motion: (v) => v === "less" || v === "full", remember: (v) => v === "off", ai: (v) => v === "off", language: (v) => /^[a-z]{2}$/.test(v),
};
export const SETTING_KEYS = [...Object.keys(SETTINGS), "reading", "speech", "slides"].map((k) => KEYS[k]);

export const makeBackup = () => {
  const lessons = [...readLessons()], library = readLibrary();
  return JSON.stringify({
    app: COURSE.app, version: 2, appVersion: APP_VERSION, createdAt: new Date().toISOString(), counts: { lessons: lessons.length, saved: library.saved.length, history: library.history.length },
    lessons, library, cards: readCards(), settings: { ...Object.fromEntries(Object.keys(SETTINGS).map((k) => [k, get(KEYS[k])])), reading: readReading(), speech: readSpeech(), slides: readSlides() },
  }, null, 1);
};

/** Checks a backup before anything changes. Throws an Error with words for the reader. Reads version 1 too, which had no library. */
export function openBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`This file isn’t a backup. Choose a file named ${COURSE.app}-backup.`); }
  if (data?.app !== COURSE.app) throw new Error(`This isn’t a backup from ${COURSE.called}.`);
  if (!(data.version <= 2)) throw new Error(`This backup is from a newer version of ${COURSE.called}. Reload the page and try again.`);
  if (!Array.isArray(data.lessons)) throw new Error("This backup is damaged: the list of lessons is missing.");
  const given = data.settings && typeof data.settings === "object" ? data.settings : null, settings = given && {};
  for (const k in given && SETTINGS) settings[KEYS[k]] = SETTINGS[k](given[k]) ? given[k] : null;
  for (const k of ["reading", "speech", "slides"]) if (given) settings[KEYS[k]] = given[k] && typeof given[k] === "object" ? JSON.stringify(given[k]) : null;
  return { lessons: [...new Set(data.lessons.filter(isId))], library: cleanLibrary(data.library ?? {}), cards: Array.isArray(data.cards) ? cleanCards(data.cards) : [], settings, createdAt: Number.isNaN(Date.parse(data.createdAt)) ? null : data.createdAt };
}

/** Adds a backup to what is here. Nothing is removed. Gives back how much is new, and a way to undo exactly that. */
export function addBackup(backup) {
  const done = readLessons(), here = readLibrary(), mine = new Map(here.history.map((h) => [h.id, h]));
  const lessons = backup.lessons.filter((id) => !done.has(id)), saved = backup.library.saved.filter((id) => !here.saved.includes(id)), history = new Map(mine);
  for (const h of backup.library.history) { const own = mine.get(h.id); history.set(h.id, own ? { id: h.id, progress: Math.max(own.progress, h.progress), at: Math.max(own.at, h.at) } : h); }
  let kept = [saveLessons(new Set([...done, ...lessons])), saveLibrary({ saved: [...here.saved, ...saved], history: [...history.values()].sort((a, b) => b.at - a.at).slice(0, HISTORY_MAX) })].every(Boolean);
  // The newer answer counts.
  const before = new Map(readCards().map((c) => [c.id, c])), cards = new Map(before);
  for (const c of backup.cards ?? []) if (!(before.get(c.id)?.at >= c.at)) cards.set(c.id, c);
  kept = saveCards([...cards.values()]) && kept;
  const undo = () => {
    saveCards(readCards().map((c) => (c.at === cards.get(c.id)?.at ? before.get(c.id) : c)).filter(Boolean));
    saveLessons(new Set([...readLessons()].filter((id) => !lessons.includes(id))));
    const now = readLibrary(), same = (a, b) => a && b && a.at === b.at && a.progress === b.progress;
    saveLibrary({ saved: now.saved.filter((id) => !saved.includes(id)), history: now.history.map((h) => (same(h, history.get(h.id)) ? mine.get(h.id) : h)).filter(Boolean) });
  };
  return { lessons: lessons.length, saved: saved.length, history: history.size - mine.size, kept, undo };
}
