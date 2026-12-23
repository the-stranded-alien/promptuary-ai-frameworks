// The parts every Promptuary app has: theme, Settings, Help, search, tooltips and toasts.
import { APP_VERSION, COURSE, KEYS, RELEASES } from "../config.js";
import { icon } from "../icons.js";
import { PAGES } from "../course.js";
import { SIZE } from "../built.js";
import { go as open, ROOT } from "./address.js";
import { addBackup, get, isDamaged, isRemembering, makeBackup, openBackup, RATES, READING, readLessons, readLibrary, readReading, readSpeech, saveLessons, saveLibrary, set, SETTING_KEYS, still, unreadable } from "./saved.js";
import { canAI, isAI, language, LANGUAGES } from "./reader.js";
import { esc, makeIndex, rank, slug, snippet } from "./text.js";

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

const theme = () => (["light", "dark", "sepia"].includes(get(KEYS.theme)) ? get(KEYS.theme) : "system");
const isDark = () => theme() === "dark" || (theme() === "system" && asks("(prefers-color-scheme: dark)"));
const isHigh = () => (get(KEYS.contrast) ? get(KEYS.contrast) === "high" : asks("(prefers-contrast: more)"));

/** Calm is for long reading, Bold is the look the courses began with. */
const look = () => (get(KEYS.look) === "bold" ? "bold" : "calm");

function paintLook() {
  const root = document.documentElement, dark = isDark();
  root.classList.toggle("dark", dark);
  root.classList.toggle("theme-sepia", theme() === "sepia");
  root.classList.toggle("high-contrast", isHigh());
  root.dataset.look = look();
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue("--surface").trim();
  const label = `Switch to ${dark ? "light" : "dark"} theme`, button = $("theme-button");
  button.innerHTML = icon(dark ? "Sun" : "Moon");
  button.ariaLabel = button.dataset.tooltip = label;
}
function keepSetting(key, value) { if (!set(key, value)) toast("This browser won’t save settings, so this lasts until you close the page."); }
function changeLook(key, value) {
  keepSetting(key, value);
  if (document.startViewTransition && !still()) document.startViewTransition(paintLook);
  else paintLook();
}

/** The styles for less movement follow the device. This makes them follow the reader when the reader has chosen. */
let motionRules;
function paintMotion() {
  motionRules ??= [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((rule) => rule.media?.mediaText.includes("prefers-reduced-motion")).map((rule) => [rule.media, rule.media.mediaText]);
  for (const [media, own] of motionRules) media.mediaText = get(KEYS.motion) ? (still() ? "all" : "not all") : own;
}

function changeReading(change) {
  const next = change ? { ...readReading(), ...change } : null;
  keepSetting(KEYS.reading, next && JSON.stringify(next));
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

const SECTIONS = [["appearance", "Appearance", "Appearance"], ["accessibility", "Accessibility", "Accessibility"], ["reading", "Reading", "Reading"], ["features", "Features", "Features"], ["storage", "Storage", "Storage"], ["app", "App", "App"], ["versions", "Versions", "Versions"], ["about", "About", "Info"]];
const row = (label, hint, control) => `<div class="set-row"><div><b>${label}</b><p>${hint}</p></div>${control}</div>`;
/** Two to four choices side by side. The first one of `choices` that equals `now` is pressed. */
const segments = (name, label, now, choices) => `<div class="segments" role="radiogroup" aria-label="${label}">${choices.map(([value, text]) => `<label><input type="radio" name="${name}" value="${value}" ${value === now ? "checked" : ""}>${text}</label>`).join("")}</div>`;
const themeCards = (name, now, list) => list.map(([id, label, ic, hint]) => `
      <label class="theme-card"><input type="radio" name="${name}" value="${id}" ${now === id ? "checked" : ""}><span class="theme-mini mini-${id}" aria-hidden="true"><i></i><i></i><i></i></span><span class="theme-name">${ic ? icon(ic, 16) : ""}${label}</span>${hint ? `<small>${hint}</small>` : ""}</label>`).join("");
const PANELS = {
  appearance: () => `<fieldset class="themes two"><legend>Look</legend>${themeCards("look", look(), [["calm", "Calm", "", "Easy on the eyes, for long reading"], ["bold", "Bold", "", "Thick lines and strong colours"]])}</fieldset>
    <fieldset class="themes four"><legend>Theme</legend>${themeCards("theme", theme(), [["system", "System", "SystemTheme"], ["light", "Light", "Sun"], ["dark", "Dark", "Moon"], ["sepia", "Sepia", "Sepia"]])}</fieldset>
    <p class="hint">System follows your device, and changes when it does.</p>`,
  accessibility: () => `<p class="hint">System follows the setting of your device.</p>
    ${row("High contrast", "Stronger text and borders. Works with every theme.", segments("contrast", "High contrast", get(KEYS.contrast) ?? "", [["", "System"], ["high", "On"], ["normal", "Off"]]))}
    ${row("Reduce motion", "Drawings, charts and buttons change without moving.", segments("motion", "Reduce motion", get(KEYS.motion) ?? "", [["", "System"], ["less", "On"], ["full", "Off"]]))}
    <p class="hint">Text size, spacing and a font made for easy reading are in Reading.</p><button class="btn" data-section="reading">Open Reading</button>`,
  reading: () => {
    const now = readReading(), order = { size: ["small", "normal", "large", "larger"], spacing: ["tight", "normal", "loose"], width: ["narrow", "normal", "wide"] };
    const choices = (k) => (order[k] ? order[k].map((id) => READING[k].find((c) => c[0] === id)) : READING[k]);
    const group = (k, legend, sample) => `<fieldset class="choices ${sample ? "fonts" : ""}"><legend>${legend}</legend>${choices(k).map(([id, name]) => `<label class="choice"><input type="radio" name="${k}" value="${id}" data-reading ${now[k] === id ? "checked" : ""}>${sample ? `<span class="sample" data-font="${id}" aria-hidden="true">${sample}</span>` : ""}<span>${name}</span></label>`).join("")}</fieldset>`;
    return `<p class="hint">For the lessons and their code. Buttons and menus stay the same.</p>
      <div class="reading-preview" aria-hidden="true"><p>${COURSE.sample.text}</p><pre>${COURSE.sample.code}</pre></div>
      ${group("text", "Text font", "Ag")}${group("code", "Code font", "{}")}${group("size", "Text size")}${group("spacing", "Line spacing")}${group("width", "Column width")}
      <label class="set-row"><div><b>Justify text</b><p>Straight edges on both sides, with hyphens.</p></div><input type="checkbox" role="switch" class="switch" id="justify" ${now.justify === "on" ? "checked" : ""}></label>
      <button class="btn" data-act="reading">Use the normal settings</button>`;
  },
  features: () => {
    const remember = `<label class="set-row"><div><b>Remember what I read</b><p>Shows where you stopped, in Your library. Turning it off keeps what is there: delete that in Storage.</p></div><input type="checkbox" role="switch" class="switch" id="remember" ${isRemembering() ? "checked" : ""}></label>`;
    const { summarise, translate } = canAI(), ai = isAI();
    const smart = summarise || translate ? `<label class="set-row"><div><b>Hide AI features</b><p>Removes Summarise and Translate from the lessons. They use the AI in your browser, and nothing is sent anywhere.</p></div><input type="checkbox" role="switch" class="switch" id="hide-ai" ${ai ? "" : "checked"}></label>${ai && translate ? row("Translate into", "", `<select id="language" aria-label="Translate into">${LANGUAGES.map(([code, name]) => `<option value="${code}" ${language()[0] === code ? "selected" : ""}>${name}</option>`).join("")}</select>`) : ""}` : row("Summarise and translate", "This browser has no AI of its own. A recent Chrome or Edge on a computer can do both on your device.", "");
    if (!("speechSynthesis" in window)) return remember + smart;
    const now = readSpeech(), voices = speechSynthesis.getVoices().filter((v) => /^en/.test(v.lang));
    return `${remember}${smart}<p class="hint">“Listen” at the top of a lesson reads it aloud with a voice of your device.</p>
      ${row("Voice", "", `<select id="voice" aria-label="Voice"><option value="">Your device’s own</option>${voices.map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === now.voice ? "selected" : ""}>${esc(v.name)}${v.localService ? "" : ", uses the internet"}</option>`).join("")}</select>`)}
      ${row("Speed", "", segments("rate", "Speed", now.rate, RATES.map((x) => [x, `${x}×`])))}
      <button class="btn" data-act="try">${icon("Speak", 16)}Try it</button>`;
  },
  storage: () => {
    const done = readLessons().size, { saved, history } = readLibrary(), last = get(KEYS.backup), used = Object.values(KEYS).reduce((n, k) => n + (get(k)?.length || 0), 0);
    return `<div class="space"><p><span>Space used</span><span><b>${used < 1000 ? "less than 1 KB" : `${Math.round(used / 1000)} KB`}</b> of about 5 MB</span></p></div>
    ${row("Your library", `${lessons(done)} of ${PAGES.length} done, ${saved.length} saved. Kept in this browser only.`, "")}
    ${row("Keep my progress", "Browsers may clear site data when the disk is nearly full. Ask this one not to.", `<button class="btn" data-act="keep">${icon("Shield", 16)}Keep my progress</button>`)}
    ${unreadable() ? row("Progress that couldn’t be read", "Something damaged a part of your library. It is kept as it was. Download it before you clear this browser.", `<button class="btn" data-act="damaged">${icon("Download", 16)}Download it</button>`) : ""}
    ${COURSE.offline ? row("Read without a connection", `Keeps every lesson on this device, about ${SIZE}. Lessons you have opened or saved are kept by themselves.`, `<button class="btn" data-act="offline">${icon("Download", 16)}Keep all lessons</button>`) : ""}
    ${row("Back up", last ? `Last backup: ${day(last)}.` : "Saves your library and your settings to one file on your device.", `<button class="btn" data-act="backup">${icon("Download", 16)}Back up</button>`)}
    ${row("Restore", "Adds a backup to what’s here. Nothing is removed.", `<button class="btn" data-act="restore">${icon("Upload", 16)}Restore…</button><input type="file" accept=".json,application/json" hidden aria-label="Backup file">`)}
    <div id="restoring"></div><p class="hint" id="storage-says" role="status"></p>
    ${row("Reset my settings", "Look, theme, fonts and the rest go back to normal. Your progress stays.", `<button class="btn" data-act="reset">Reset my settings</button>`)}
    ${row("Delete my progress", "Marks every lesson as not done. The rest stays.", `<button class="btn danger" data-act="delete" ${done ? "" : "disabled"}>${icon("Trash", 16)}Delete my progress</button>`)}
    ${row("Delete my saved lessons", "Empties the list. The lessons stay in the course.", `<button class="btn danger" data-act="deleteSaved" ${saved.length ? "" : "disabled"}>${icon("Trash", 16)}Delete saved lessons</button>`)}
    ${row("Delete my reading history", "Forgets which lessons you opened and how far you got.", `<button class="btn danger" data-act="deleteHistory" ${history.length ? "" : "disabled"}>${icon("Trash", 16)}Delete history</button>`)}`;
  },
  app: () => `<p class="hint">Installed, ${COURSE.called} opens in its own window, from your dock or home screen.${COURSE.offline ? " Lessons you have opened work without a connection either way." : ""}</p>
    <div class="set-row"><img src="${ROOT.pathname}icon-192.png" alt="" width="42" height="42"><div style="flex:1"><b>${COURSE.name}</b><p>Version ${APP_VERSION}</p></div>${installed ? '<span class="chip">Installed</span>' : offer ? '<button class="btn main" data-act="install">Install</button>' : ""}</div>
    ${installed || offer ? "" : `<p class="hint">This browser doesn’t offer installing from here. In Chrome or Edge, use the install icon in the address bar. In Safari, choose File, Add to Dock on a Mac, or Share, Add to Home Screen on iPhone and iPad.</p>`}`,
  versions: () => RELEASES.map((r) => `<div class="release"><h4>${r.version}</h4><time datetime="${r.date}">${day(r.date)}</time><ul>${r.notes.map((n) => `<li>${n}</li>`).join("")}</ul>${r.open ? `<button class="btn" data-section="${r.open[0]}">${r.open[1]}</button>` : ""}</div>`).join(""),
  about: () => `<div class="about"><img src="${ROOT.pathname}favicon.svg" alt="" width="48" height="48"><h4>Promptuary ${COURSE.name} <span class="chip">Version ${APP_VERSION}</span></h4>
    <p>${COURSE.about}</p>
    <p class="private">${icon("Lock", 16)}Runs on your device. Nothing is uploaded.</p>
    <p class="hint">${COURSE.credit}</p>
    <a class="btn" href="https://promptuary.in" target="_blank" rel="noopener">More Promptuary apps</a></div>`,
};

// Chrome and Edge say when the course can be installed. Until then there is nothing to press.
let offer, installed = asks("(display-mode: standalone)");
const redrawApp = () => { if ($("settings-dialog").querySelector("nav [aria-current]")?.dataset.section === "app") showSection("app"); };
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e; redrawApp(); });
addEventListener("appinstalled", () => { installed = true; offer = undefined; redrawApp(); });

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

function download(name, text) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** Sets every setting at once: what is missing goes back to normal. Gives back a way to undo it. */
function putSettings(values) {
  const before = Object.fromEntries(SETTING_KEYS.map((k) => [k, get(k)]));
  SETTING_KEYS.forEach((k) => set(k, values[k] ?? null)); paintLook(); paintReading(); paintMotion(); dispatchEvent(new Event("reader"));
  return () => putSettings(before);
}
/** Empties one list of the library, with Undo. */
function empty(name, says) {
  const before = readLibrary()[name];
  saveLibrary({ ...readLibrary(), [name]: [] });
  $("settings-dialog").close();
  toast(says, { label: "Undo", run() { const now = readLibrary(), id = (x) => x.id ?? x, there = new Set(now[name].map(id)); saveLibrary({ ...now, [name]: [...now[name], ...before.filter((x) => !there.has(id(x)))] }); } });
}
let waiting; // a backup that was read and is waiting for a yes
function showBackup(backup) {
  waiting = backup;
  const { lessons: done, library: { saved, history }, settings, createdAt } = backup;
  $("restoring").innerHTML = `<div class="restoring" role="group" aria-label="The backup you chose"><b>${createdAt ? `Backup of ${day(createdAt)}` : "Backup without a date"}</b><p>${lessons(done.length)} done, ${saved.length} saved, ${history.length} in your history.</p>${settings ? '<label><input type="checkbox" id="with-settings"> Bring back its settings too, instead of mine</label>' : ""}<div><button class="btn main" data-act="add">Add it</button><button class="btn" data-act="cancel">Cancel</button></div></div>`;
  $("restoring").querySelector("button").focus();
}

const ACTIONS = {
  reading() { changeReading(null); showSection("reading"); },
  async install() { const asked = offer; offer = undefined; await asked?.prompt(); redrawApp(); },
  try() { dispatchEvent(new CustomEvent("read-aloud", { detail: COURSE.sample.text })); },
  reset() {
    const undo = putSettings({});
    $("settings-dialog").close();
    toast("Your settings are back to normal.", { label: "Undo", run: undo });
  },
  add() {
    const { lessons: n, saved, undo, kept } = addBackup(waiting), settings = $("with-settings")?.checked ? putSettings(waiting.settings) : null;
    $("settings-dialog").close();
    if (kept) toast(`Restored: ${lessons(n)} added${saved ? `, ${saved} saved` : ""}${settings ? ", with your settings" : ""}.`, { label: "Undo", run() { undo(); settings?.(); } });
  },
  cancel() { showSection("storage"); },
  async keep(say) {
    const yes = await navigator.storage?.persist?.().catch(() => false);
    say(yes ? "Protected. The browser won’t clear your progress by itself." : "The browser said no for now. Keep a backup instead.");
  },
  async offline(say) {
    if (!("serviceWorker" in navigator) || !(await navigator.serviceWorker.getRegistration())) return say("This browser can’t keep lessons here. Open the course on its own address, in a normal window.");
    await navigator.serviceWorker.ready;
    let done = 0;
    const queue = PAGES.map((p) => new URL(`chapters/${p.id}.html`, ROOT));
    const work = async () => { for (let url; (url = queue.shift()); ) { const r = await fetch(url).catch(() => null); if (r?.ok) { await r.text(); done++; } if (done % 10 === 0) say(`${done} of ${PAGES.length} lessons kept…`); } };
    await Promise.all([1, 2, 3, 4, 5, 6].map(work));
    say(done === PAGES.length ? "Every lesson is on this device now." : `${done} of ${PAGES.length} lessons were kept. Check your connection and try again.`);
  },
  backup(say) {
    download(`${COURSE.app}-backup-${new Date().toLocaleDateString("en-CA")}.json`, makeBackup());
    set(KEYS.backup, new Date().toISOString());
    say(`Backup of ${lessons(readLessons().size)} downloaded.`);
  },
  damaged(say) { download(`${COURSE.app}-unreadable.txt`, unreadable()); say("Downloaded. Your browser still has its copy."); },
  deleteSaved() { empty("saved", "Your saved lessons were deleted."); },
  deleteHistory() { empty("history", "Your reading history was deleted."); },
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
    if (e.target.name === "look") changeLook(KEYS.look, e.target.value);
    if (e.target.name === "theme") changeLook(KEYS.theme, e.target.value === "system" ? null : e.target.value);
    if ("reading" in e.target.dataset) changeReading({ [e.target.name]: e.target.value });
    if (e.target.name === "contrast") changeLook(KEYS.contrast, e.target.value || null);
    if (e.target.name === "motion") { keepSetting(KEYS.motion, e.target.value || null); paintMotion(); }
    if (e.target.id === "remember") keepSetting(KEYS.remember, e.target.checked ? null : "off");
    if (e.target.id === "hide-ai") { keepSetting(KEYS.ai, e.target.checked ? "off" : null); showSection("features"); $("hide-ai").focus(); }
    if (e.target.id === "language") keepSetting(KEYS.language, e.target.value);
    if (["hide-ai", "language"].includes(e.target.id)) dispatchEvent(new Event("reader"));
    if (e.target.id === "justify") changeReading({ justify: e.target.checked ? "on" : "off" });
    if (e.target.id === "voice") keepSetting(KEYS.speech, JSON.stringify({ ...readSpeech(), voice: e.target.value }));
    if (e.target.name === "rate") keepSetting(KEYS.speech, JSON.stringify({ ...readSpeech(), rate: Number(e.target.value) }));
    if (e.target.type !== "file" || !e.target.files[0]) return;
    try {
      showBackup(openBackup(await e.target.files[0].text())); say("");
    } catch (error) { e.target.value = ""; say(error.message); }
  });
}

// --- Help ---

const KEYS_HELP = [[mac ? "⌘ K" : "Ctrl K", "Search the lessons"], ["S", "Save this lesson"], ["[", "Previous lesson"], ["]", "Next lesson"], ["?", "Open Help"], ["Esc", "Close a dialog"]];
function openHelp() {
  $("help-dialog").innerHTML = `${title("help-title", "Help")}<div class="dialog-body" tabindex="0" role="region" aria-label="Help topics">
    ${COURSE.help.map(([heading, text]) => `<h3>${heading}</h3>${text}`).join("\n    ")}
    <h3>Your progress</h3><p>A lesson counts as done when you press Next or Mark as done at its end. Save keeps one for later. Both are in Your library, at the top of the menu, and stay in this browser. You can back them up in Settings. Fonts and text size are there too, under Reading.</p><p><button class="btn" data-storage>Open Storage</button></p>
    <h3>Shortcuts</h3><dl class="keys">${KEYS_HELP.map(([k, what]) => `<div><dt><kbd>${k}</kbd></dt><dd>${what}</dd></div>`).join("")}</dl></div>`;
  $("help-dialog").showModal();
}

// --- search ---

let index;
/** Loaded the first time somebody searches. */
const buildIndex = () => (index ??= fetch(new URL("search.json", ROOT)).then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then((all) => makeIndex(all, PAGES)));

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
  const go = (option) => { if (option) { dialog.close(); open(...option.dataset.to.split("/")); } };
  const draw = () => {
    const query = input.value.trim(), done = readLessons();
    const found = query ? rank(entries, query) : PAGES.filter((p) => !done.has(p.id)).slice(0, 7).map((page) => ({ page, heading: "", text: "" }));
    box.innerHTML = found.map((e, i) => `<div role="option" id="result-${i}" data-to="${e.page.id}${e.heading ? `/${slug(e.heading)}` : ""}"><b>${esc(e.heading || e.page.name)}</b><small>${esc(e.heading ? `${e.page.group.title}: ${e.page.name}` : e.page.group.title)}</small>${query && e.text.trim() ? `<span>${esc(snippet(e, query))}</span>` : ""}</div>`).join("");
    none.textContent = found.length ? "" : query ? `Nothing found for “${query}”. Try one shorter word, such as “${COURSE.tryWord}”.` : "You have finished every lesson.";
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
  paintMotion();
  if ("speechSynthesis" in window) speechSynthesis.getVoices(); // Chrome loads the list after the first time it is asked
  for (const query of ["(prefers-color-scheme: dark)", "(prefers-contrast: more)"]) matchMedia(query).addEventListener("change", paintLook);
  addEventListener("storage", (e) => { if ([KEYS.look, KEYS.theme, KEYS.contrast, null].includes(e.key)) paintLook(); if ([KEYS.reading, null].includes(e.key)) paintReading(); if ([KEYS.motion, null].includes(e.key)) paintMotion(); if ([KEYS.read, KEYS.library, null].includes(e.key)) dispatchEvent(new Event("progress")); });
  let told = false; // once is enough: every lesson would say it again
  addEventListener("not-saved", () => { if (!told) toast("Your progress couldn’t be saved: this browser’s storage is full or turned off.", { label: "Back up", run: () => ACTIONS.backup(() => {}) }); told = true; });
  if (isDamaged()) toast("Some of your progress couldn’t be read. It is kept safe.", { label: "Show me", run: () => openSettings("storage") });
  // Calm replaced the look people knew. They hear it once, and can go back with one press.
  else if (!get(KEYS.seen) && !get(KEYS.look) && [KEYS.read, KEYS.theme, KEYS.contrast, KEYS.reading].some(get)) toast("New: a calmer look for long reading.", { label: "Use the bold look", run: () => changeLook(KEYS.look, "bold") });
  set(KEYS.seen, APP_VERSION);
  setUpSettings();
  closeOnBackdrop($("help-dialog"));
  closeOnBackdrop($("search-dialog"));
  $("help-dialog").addEventListener("click", (e) => {
    const go = e.target.closest("[data-go]")?.dataset.go;
    if (go) { $("help-dialog").close(); open(go); }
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
    if (e.key === "s") document.querySelector("#page .save")?.click();
    if (e.key === "[") step(-1);
    if (e.key === "]") step(1);
  });
}
