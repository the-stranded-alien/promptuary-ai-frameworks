// The parts every Promptuary app has: theme, Settings, Help, search, tooltips and toasts.
import { icon } from "./icons.js";
import { PAGES } from "./chapters.js";
import { APP_VERSION, get, KEYS, makeBackup, openBackup, READING, readLessons, readReading, RELEASES, saveLessons, set } from "./saved.js";
import { esc } from "./util.js";

const $ = (id) => document.getElementById(id);
const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const lessons = (n) => `${n} ${n === 1 ? "lesson" : "lessons"}`;
const asks = (query) => matchMedia(query).matches;

// --- toast ---

let hiding;
export function toast(text, action) {
  clearTimeout(hiding);
  $("toast").innerHTML = `<div class="toast"><span>${esc(text)}</span>${action ? `<button>${esc(action.label)}</button>` : ""}</div>`;
  $("toast").querySelector("button")?.addEventListener("click", () => { $("toast").innerHTML = ""; action.run(); });
  hiding = setTimeout(() => ($("toast").innerHTML = ""), action ? 8000 : 3000);
}

// --- theme ---

const theme = () => (["light", "dark"].includes(get(KEYS.theme)) ? get(KEYS.theme) : "system");
const isDark = () => theme() === "dark" || (theme() === "system" && asks("(prefers-color-scheme: dark)"));
const isHigh = () => (get(KEYS.contrast) ? get(KEYS.contrast) === "high" : asks("(prefers-contrast: more)"));

function paintLook() {
  const root = document.documentElement, dark = isDark();
  root.classList.toggle("dark", dark);
  root.classList.toggle("high-contrast", isHigh());
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue("--surface").trim();
  const label = `Switch to ${dark ? "light" : "dark"} theme`, button = $("theme-button");
  button.innerHTML = icon(dark ? "Sun" : "Moon");
  button.ariaLabel = button.dataset.tooltip = label;
}
function changeLook(key, value) {
  if (!set(key, value)) toast("This browser won’t save settings, so this lasts until you close the page.");
  if (document.startViewTransition && !asks("(prefers-reduced-motion: reduce)")) document.startViewTransition(paintLook);
  else paintLook();
}

function changeReading(change) {
  const next = change ? { ...readReading(), ...change } : null;
  if (!set(KEYS.reading, next && JSON.stringify(next))) toast("This browser won’t save settings, so this lasts until you close the page.");
  paintReading(next || undefined);
}
const paintReading = (reading = readReading()) => Object.keys(READING).forEach((k) => (document.documentElement.dataset[k] = reading[k] ?? READING[k][0][0]));

// --- dialogs ---

function closeOnBackdrop(dialog) {
  let started = false;
  dialog.addEventListener("mousedown", (e) => (started = e.target === dialog));
  dialog.addEventListener("click", (e) => { if ((started && e.target === dialog) || e.target.closest("[data-close]")) dialog.close(); });
}
const title = (id, text, note = "") => `<header class="dialog-title"><div><h2 id="${id}">${text}</h2>${note && `<p>${note}</p>`}</div><button class="pr-icon-btn" data-close aria-label="Close" data-tooltip="Close">${icon("X")}</button></header>`;

// --- Settings ---

const SECTIONS = [["appearance", "Appearance", "Appearance"], ["reading", "Reading", "Reading"], ["storage", "Storage", "Storage"], ["versions", "Versions", "Versions"], ["about", "About", "Info"]];
const row = (label, hint, control) => `<div class="set-row"><div><b>${label}</b><p>${hint}</p></div>${control}</div>`;
const PANELS = {
  appearance: () => `<fieldset class="themes"><legend>Theme</legend>${[["system", "System", "SystemTheme"], ["light", "Light", "Sun"], ["dark", "Dark", "Moon"]].map(([id, label, ic]) => `
      <label class="theme-card"><input type="radio" name="theme" value="${id}" ${theme() === id ? "checked" : ""}><span class="theme-mini mini-${id}" aria-hidden="true"><i></i><i></i><i></i></span><span class="theme-name">${icon(ic, 16)}${label}</span></label>`).join("")}</fieldset>
    <p class="hint">System follows your device, and changes when it does.</p>
    <label class="set-row"><div><b>High contrast</b><p>Stronger text and borders. Works with light and dark.</p></div><input type="checkbox" role="switch" class="switch" id="contrast" ${isHigh() ? "checked" : ""}></label>`,
  reading: () => {
    const now = readReading(), order = { size: ["small", "normal", "large", "larger"], spacing: ["tight", "normal", "loose"] };
    const choices = (k) => (order[k] ? order[k].map((id) => READING[k].find((c) => c[0] === id)) : READING[k]);
    const group = (k, legend, sample) => `<fieldset class="choices ${sample ? "fonts" : ""}"><legend>${legend}</legend>${choices(k).map(([id, name]) => `<label class="choice"><input type="radio" name="${k}" value="${id}" data-reading ${now[k] === id ? "checked" : ""}>${sample ? `<span class="sample" data-font="${id}" aria-hidden="true">${sample}</span>` : ""}<span>${name}</span></label>`).join("")}</fieldset>`;
    return `<p class="hint">For the lessons and their code. Buttons and menus stay the same.</p>
      <div class="reading-preview" aria-hidden="true"><p>An agent is a loop. The model asks for a tool, your code runs it, and the model reads the result.</p><pre>if tries &lt;= 3 and answer != "": return 0O1lI</pre></div>
      ${group("text", "Text font", "Ag")}${group("code", "Code font", "{}")}${group("size", "Text size")}${group("spacing", "Line spacing")}
      <button class="btn" data-act="reading">Use the normal settings</button>`;
  },
  storage: () => {
    const done = readLessons().size, last = get(KEYS.backup), used = Object.values(KEYS).reduce((n, k) => n + (get(k)?.length || 0), 0);
    return `<div class="space"><p><span>Space used</span><span><b>${used < 1000 ? "less than 1 KB" : `${Math.round(used / 1000)} KB`}</b> of about 5 MB</span></p></div>
    ${row("Your progress", `${lessons(done)} of ${PAGES.length} done. Kept in this browser only.`, "")}
    ${row("Keep my progress", "Browsers may clear site data when the disk is nearly full. Ask this one not to.", `<button class="btn" data-act="keep">${icon("Shield", 16)}Keep my progress</button>`)}
    ${row("Back up", last ? `Last backup: ${day(last)}.` : "Saves your progress to one file on your device.", `<button class="btn" data-act="backup">${icon("Download", 16)}Back up</button>`)}
    ${row("Restore", "Adds the lessons from a backup to what’s here. Nothing is removed.", `<button class="btn" data-act="restore">${icon("Upload", 16)}Restore…</button><input type="file" accept=".json,application/json" hidden aria-label="Backup file">`)}
    <p class="hint" id="storage-says" role="status"></p>
    ${row("Delete my progress", "Marks every lesson as not done. Your settings stay.", `<button class="btn danger" data-act="delete" ${done ? "" : "disabled"}>${icon("Trash", 16)}Delete my progress</button>`)}`;
  },
  versions: () => RELEASES.map((r) => `<div class="release"><h4>${r.version}</h4><time datetime="${r.date}">${day(r.date)}</time><ul>${r.notes.map((n) => `<li>${n}</li>`).join("")}</ul></div>`).join(""),
  about: () => `<div class="about"><img src="favicon.svg" alt="" width="48" height="48"><h4>Promptuary AI Frameworks <span class="chip">Version ${APP_VERSION}</span></h4>
    <p>A course on Pydantic AI, LangChain, LangGraph and Temporal. It starts with a guide to each one, then puts them together in one simple story.</p>
    <p class="private">${icon("Lock", 16)}Runs on your device. Nothing is uploaded.</p>
    <p class="hint">This course is not made by the makers of these frameworks. Their official docs are linked from every lesson.</p>
    <a class="btn" href="https://promptuary.in" target="_blank" rel="noopener">More Promptuary apps</a></div>`,
};

function showSection(id) {
  const dialog = $("settings-dialog"), [, label] = SECTIONS.find((s) => s[0] === id);
  dialog.querySelectorAll("nav button").forEach((b) => (b.dataset.section === id ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
  dialog.querySelector(".settings-panel").innerHTML = `<h3 id="section-title">${label}</h3>${PANELS[id]()}`;
}
export function openSettings(section = "appearance") {
  const dialog = $("settings-dialog");
  dialog.innerHTML = `${title("settings-title", "Settings", "Saved in this browser.")}<div class="settings-body"><nav aria-label="Settings sections">${SECTIONS.map(([id, label, ic]) => `<button data-section="${id}">${icon(ic, 16)}${label}</button>`).join("")}</nav>
    <div class="settings-panel" role="region" aria-labelledby="section-title" tabindex="0"></div></div>`;
  showSection(section);
  dialog.showModal();
}

const ACTIONS = {
  reading() { changeReading(null); showSection("reading"); },
  async keep(say) {
    const yes = await navigator.storage?.persist?.().catch(() => false);
    say(yes ? "Protected. The browser won’t clear your progress by itself." : "The browser said no for now. Keep a backup instead.");
  },
  backup(say) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([makeBackup()], { type: "application/json" }));
    link.download = `promptuary-ai-frameworks-backup-${new Date().toLocaleDateString("en-CA")}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    set(KEYS.backup, new Date().toISOString());
    say(`Backup of ${lessons(readLessons().size)} downloaded.`);
  },
  restore() { $("settings-dialog").querySelector("input[type=file]").click(); },
  delete() {
    const before = readLessons();
    saveLessons(new Set());
    $("settings-dialog").close();
    toast("Your progress was deleted.", { label: "Undo", run: () => saveLessons(new Set([...before, ...readLessons()])) });
  },
};

function setUpSettings() {
  const dialog = $("settings-dialog"), say = (text) => (dialog.querySelector("#storage-says").textContent = text);
  closeOnBackdrop(dialog);
  dialog.addEventListener("click", (e) => {
    const { section, act } = e.target.closest("button")?.dataset || {};
    if (section) showSection(section);
    if (act) ACTIONS[act](say);
  });
  dialog.addEventListener("change", async (e) => {
    if (e.target.name === "theme") changeLook(KEYS.theme, e.target.value === "system" ? null : e.target.value);
    if ("reading" in e.target.dataset) changeReading({ [e.target.name]: e.target.value });
    if (e.target.id === "contrast") changeLook(KEYS.contrast, e.target.checked ? "high" : "normal");
    if (e.target.type !== "file" || !e.target.files[0]) return;
    try {
      const backup = openBackup(await e.target.files[0].text());
      const before = readLessons(), all = new Set([...before, ...backup.lessons]);
      saveLessons(all);
      showSection("storage");
      say(`Restored. ${lessons(all.size - before.size)} added${backup.createdAt && !Number.isNaN(Date.parse(backup.createdAt)) ? ` from the backup of ${day(backup.createdAt)}` : ""}.`);
    } catch (error) { e.target.value = ""; say(error.message); }
  });
}

// --- Help ---

const KEYS_HELP = [[mac ? "⌘ K" : "Ctrl K", "Search the lessons"], ["[", "Previous lesson"], ["]", "Next lesson"], ["?", "Open Help"], ["Esc", "Close a dialog"]];
function openHelp() {
  $("help-dialog").innerHTML = `${title("help-title", "Help")}<div class="dialog-body" tabindex="0" role="region" aria-label="Help topics">
    <h3>Getting started</h3><p>Read the guides in any order. Each one stands alone. The story uses all of them, so it comes last.</p>
    <h3>Running examples</h3><p>You can read everything without installing anything. To run examples and offices, start the backend in the project folder, then press <b>Connect</b> at the top.</p><p><button class="btn" data-go="setup">Show me how</button></p>
    <h3>The offices in the story</h3><p>Choose a person and open a case. <b>Cut the power</b> really stops the program, and only the one this course started. What is left is what the frameworks saved.</p>
    <h3>Your progress</h3><p>A lesson counts as done when you press Next at its end. Progress stays in this browser. You can back it up in Settings. Fonts and text size are there too, under Reading.</p><p><button class="btn" data-storage>Open Storage</button></p>
    <h3>Shortcuts</h3><dl class="keys">${KEYS_HELP.map(([k, what]) => `<div><dt><kbd>${k}</kbd></dt><dd>${what}</dd></div>`).join("")}</dl></div>`;
  $("help-dialog").showModal();
}

// --- search ---

const plain = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export const slug = (text) => plain(text).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
let index;
/** One entry for each section of each page. Built the first time somebody searches. */
const buildIndex = () => (index ??= Promise.all(PAGES.map(async (page) => {
  const response = await fetch(`chapters/${page.id}.html`);
  const doc = new DOMParser().parseFromString((await response.text()).replace(/<\/(td|th|li|p|b|div|span)>/g, "$& "), "text/html"), entries = [];
  let entry = { page, heading: "", text: "" };
  entries.push(entry);
  for (const el of doc.body.children) {
    if (el.tagName === "H2") entries.push((entry = { page, heading: el.textContent, text: "" }));
    else if (el.tagName !== "H1") entry.text += ` ${el.getAttribute("heading") || ""} ${el.textContent.replace(/\s+/g, " ")}`;
  }
  return entries.filter((e) => e.heading !== "Official docs").map((e) => ({ ...e, find: plain(`${page.name} ${page.group.title}`), findHeading: plain(e.heading), findText: plain(e.text) }));
})).then((all) => all.flat()));

function rank(entries, query) {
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
function snippet(entry, query) {
  const word = plain(query).split(/\s+/)[0], text = entry.text.trim(), near = Math.max(0, plain(text).indexOf(word) - 40), at = near && text.indexOf(" ", near) + 1;
  return `${at ? "…" : ""}${text.slice(at, at + 110)}…`;
}

async function openSearch() {
  const dialog = $("search-dialog");
  if (dialog.open) return;
  dialog.innerHTML = `<div class="palette-field">${icon("Search")}<input type="text" role="combobox" aria-expanded="true" aria-controls="results" aria-label="Search the lessons" placeholder="Search the lessons" autocomplete="off" spellcheck="false" autofocus><kbd>Esc</kbd></div><div id="results" role="listbox" aria-label="Results"></div><p class="palette-none" role="status"></p>`;
  const input = dialog.querySelector("input"), box = $("results"), none = dialog.querySelector(".palette-none");
  dialog.showModal();
  let at = 0, entries = [];
  const select = (i) => {
    const options = [...box.children];
    if (!options.length) return input.removeAttribute("aria-activedescendant");
    at = (i + options.length) % options.length;
    options.forEach((o, n) => o.setAttribute("aria-selected", n === at));
    options[at].scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", options[at].id);
  };
  const go = (option) => { if (option) { dialog.close(); location.hash = option.dataset.to; } };
  const draw = () => {
    const query = input.value.trim(), done = readLessons();
    const found = query ? rank(entries, query) : PAGES.filter((p) => !done.has(p.id)).slice(0, 7).map((page) => ({ page, heading: "", text: "" }));
    box.innerHTML = found.map((e, i) => `<div role="option" id="result-${i}" data-to="${e.page.id}${e.heading ? `/${slug(e.heading)}` : ""}"><b>${esc(e.heading || e.page.name)}</b><small>${esc(e.heading ? `${e.page.group.title}: ${e.page.name}` : e.page.group.title)}</small>${query && e.text.trim() ? `<span>${esc(snippet(e, query))}</span>` : ""}</div>`).join("");
    none.textContent = found.length ? "" : query ? `Nothing found for “${query}”. Try one shorter word, such as “retry”.` : "You have finished every lesson.";
    select(0);
  };
  input.oninput = draw;
  input.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); select(at + (e.key === "ArrowDown" ? 1 : -1)); }
    if (e.key === "Enter") { e.preventDefault(); go(box.children[at]); }
  };
  box.onclick = (e) => go(e.target.closest("[role=option]"));
  draw();
  try { entries = await buildIndex(); draw(); } catch { index = undefined; none.textContent = "The lessons couldn’t be loaded for searching. Check your connection and try again."; }
}

// --- start ---

export function setUpShell({ step }) {
  $("menu-button").innerHTML = icon("Menu");
  $("search-button").innerHTML = `${icon("Search", 16)}<span>Search the lessons</span><kbd>${mac ? "⌘ K" : "Ctrl K"}</kbd>`;
  $("search-icon").innerHTML = icon("Search");
  $("settings-button").innerHTML = icon("Settings");
  $("help-button").innerHTML = icon("Help");
  paintLook();
  paintReading();
  for (const query of ["(prefers-color-scheme: dark)", "(prefers-contrast: more)"]) matchMedia(query).addEventListener("change", paintLook);
  addEventListener("storage", (e) => { if ([KEYS.theme, KEYS.contrast, null].includes(e.key)) paintLook(); if ([KEYS.reading, null].includes(e.key)) paintReading(); if ([KEYS.read, null].includes(e.key)) dispatchEvent(new Event("progress")); });
  setUpSettings();
  closeOnBackdrop($("help-dialog"));
  closeOnBackdrop($("search-dialog"));
  $("help-dialog").addEventListener("click", (e) => {
    const go = e.target.closest("[data-go]")?.dataset.go;
    if (go) { $("help-dialog").close(); location.hash = go; }
    if (e.target.closest("[data-storage]")) { $("help-dialog").close(); openSettings("storage"); }
  });
  $("theme-button").onclick = () => changeLook(KEYS.theme, isDark() ? "light" : "dark");
  $("settings-button").onclick = () => openSettings();
  $("help-button").onclick = openHelp;
  $("search-button").onclick = $("search-icon").onclick = openSearch;
  addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (!document.querySelector("dialog[open]")) openSearch();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]") || e.target.closest?.("input, select, textarea, [contenteditable]")) return;
    if (e.key === "?") { e.preventDefault(); openHelp(); }
    if (e.key === "[") step(-1);
    if (e.key === "]") step(1);
  });
}
