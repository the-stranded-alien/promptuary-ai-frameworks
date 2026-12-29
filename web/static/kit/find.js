// Finding things: the search on ⌘K, which knows lessons, actions, Settings and Help, and Help itself.
import { COURSE, KEYS, RELEASES } from "../config.js";
import { icon } from "../icons.js";
import { PAGES } from "../course.js";
import { go, ROOT } from "./address.js";
import { opened } from "./library.js";
import { slides } from "./reader.js";
import { nextUp } from "./paths.js";
import { readLessons, readLibrary } from "./saved.js";
import { changeLook, closeOnBackdrop, isDark, isHigh, look, openSettings, SECTIONS, title } from "./shell.js";
import { esc, makeIndex, mark, match, plain, rank, slug, snippet } from "./text.js";

const $ = (id) => document.getElementById(id), press = (what) => () => document.querySelector(`#page ${what}`).click();

export const mac = /Mac|iPhone|iPad/.test(navigator.platform);

// --- Help ---

const SHORTCUTS = [[mac ? "⌘ K" : "Ctrl K", "Search lessons, settings and help"], ["S", "Save this lesson"], ["[", "Previous lesson"], ["]", "Next lesson"], ["?", "Open Help"], ["Esc", "Close a dialog"]];
const to = (section, text) => `<p><button class="btn" data-open="${section}">${text}</button></p>`, page = (id, text) => `<p><button class="btn" data-go="${id}">${text}</button></p>`;
const SLIDE_KEYS = [["→", "Next step or slide. Also Space and Page Down"], ["←", "Back. Also Page Up"], ["Home", "First slide. End is the last"], ["12 ↵", "Go to slide 12"], ["N", "Speaker window, with notes and a timer"], ["O", "Overview of all slides"], ["F", "Full screen"], ["B", "Black screen"], ["T", "Light, dark or sepia"], ["Esc", "Close"]];
/** Each course adds its own in config.js, and they come first. */
const TOPICS = [
  ...COURSE.help,
  ["Levels", "<p>Every lesson is marked Beginner, Intermediate or Advanced. “Read first” names the lessons it builds on.</p>"],
  ["Drawings and charts", "<p>Press Next under a drawing to go one step on, or Play to watch it. Move the sliders of a chart: the sentence below says what changed.</p>"],
  ["Your progress", `<p>A lesson counts as done when you press Next or Mark as done at its end. Save keeps one for later. Both are in Your library, at the top of the menu, and stay in this browser.</p>${page("library", "Open your library")}`],
  ["Practice, and why things come back", `<p>A word you have seen and a question you missed come back after 1, 3, 7, 16 and 35 days. Just before you forget is the best time to repeat. What is ready today is in Your library.</p>${page("practice", "Test yourself")}${page("flashcards", "Flash cards")}`],
  ["Slides: present or download a lesson", `<p>Press Slides at the top of a lesson. Present it, or a whole module, or download it as PowerPoint or PDF. Presenting doesn’t mark a lesson as done.</p><dl class="keys">${SLIDE_KEYS.map(([k, what]) => `<div><dt><kbd>${k}</kbd></dt><dd>${what}</dd></div>`).join("")}</dl><p>To record without any buttons, add <code>?present=lesson&amp;clean=1</code> to the address of a lesson. With <code>present=module</code> it is the whole module, and with <code>slide=12</code> it begins there.</p><p>To show or download slides without the logo and the name, switch on Hide Promptuary branding.</p>`],
  ["Fonts, text size and column width", `<p>Choose a font, larger text, more space between lines, or a wider column.</p>${to("reading", "Open Reading")}`],
  ["Dark, sepia, high contrast and the Bold look", `<p>The course follows your device until you choose. Calm is made for long reading. Bold has thick lines and strong colours.</p>${to("appearance", "Open Appearance")}`],
  ["Listen, summarise and translate", `<p>The buttons at the top of a lesson read it aloud and share it. In some browsers they also summarise or translate it. All of it happens on your device.</p>${to("features", "Open Features")}`],
  ...(COURSE.offline ? [["Read without a connection", `<p>Lessons you have opened or saved also open without a connection. You can keep all of them on this device.</p>${to("storage", "Open Storage")}`]] : []),
  ["Back up, restore or delete", `<p>A backup is one file with your library and your settings. Use it to move to another browser. Restoring adds to what is there and removes nothing.</p>${to("storage", "Open Storage")}`],
  ["Install as an app", `<p>Installed, the course opens in its own window.</p>${to("app", "Open App")}`],
  ["Print a lesson", "<p>Use your browser’s own Print. A lesson prints in one clean style, without the menus.</p>"],
  ["Something is wrong in a lesson", "<p>Press “Report a mistake” at the end of the lesson. Corrections are shown in the same place.</p>"],
  ["What’s new", `<p>${RELEASES[0].notes[0]}, and more.</p>${to("versions", "See all versions")}`],
  ["Shortcuts", `<dl class="keys">${SHORTCUTS.map(([k, what]) => `<div><dt><kbd>${k}</kbd></dt><dd>${what}</dd></div>`).join("")}</dl>`],
];

/** `find` fills in the search, for when the reader came from ⌘K. */
export function openHelp(find = "") {
  const dialog = $("help-dialog");
  dialog.innerHTML = `${title("help-title", "Help")}<div class="palette-field">${icon("Search")}<input type="text" aria-label="Search Help" placeholder="Search Help" autocomplete="off" spellcheck="false" value="${esc(find)}"></div><div class="dialog-body" tabindex="0" role="region" aria-label="Help topics">${TOPICS.map(([name, html]) => `<section><h3>${name}</h3>${html}</section>`).join("")}<p class="palette-none" role="status"></p></div>`;
  const input = dialog.querySelector("input"), parts = [...dialog.querySelectorAll("section")];
  const draw = () => { const words = plain(input.value).split(/\s+/).filter(Boolean); parts.forEach((s) => (s.hidden = !words.every((w) => plain(s.textContent).includes(w)))); dialog.querySelector("[role=status]").textContent = parts.every((s) => s.hidden) ? "Nothing found. Try one shorter word, such as “font”." : ""; };
  input.oninput = draw; draw();
  dialog.showModal(); input.focus();
}
export function setUpHelp() {
  const help = $("help-dialog");
  closeOnBackdrop(help); closeOnBackdrop($("search-dialog"));
  help.addEventListener("click", (e) => { const { go: lesson, open } = e.target.closest("[data-go],[data-open]")?.dataset ?? {}; if (!lesson && !open) return; help.close(); if (open) openSettings(open); else go(lesson); });
}

// --- what ⌘K can do and open, apart from lessons ---

const ALSO = { appearance: "theme dark light sepia high contrast look bold calm", accessibility: "motion animation movement", reading: "font size text width column spacing lines justify", features: "voice speed listen translate summarise ai history remember", storage: "backup restore delete progress offline space reset", app: "install offline", versions: "whats new release notes changes", about: "privacy contact" };
function things() {
  const button = (what) => document.querySelector(`#page ${what}`), dark = isDark(), high = isHigh(), bold = look() === "bold", act = (ic, name, also, run, kind = "Action") => ({ ic, name, also, run, kind });
  return [
    ...(button(".save") ? [act("Bookmark", button(".save").getAttribute("aria-pressed") === "true" ? "Remove this lesson from saved" : "Save this lesson", "bookmark keep", press(".save"))] : []),
    ...(button("[data-done]") ? [act("Check", button("[data-done]").textContent.trim(), "finished progress", press("[data-done]"))] : []),
    ...(button("[data-tool=listen]") ? [act("Speak", "Listen to this lesson", "read aloud speech", press("[data-tool=listen]"))] : []),
    ...(button("[data-tool=share]") ? [act("Link", "Share this lesson", "copy link address", press("[data-tool=share]"))] : []),
    ...(button("[data-tool=slides]") ? [act("Slides", "Present this lesson", "slides slideshow presentation powerpoint video record", () => slides((m) => m.present({ scope: "lesson", id: $("page").dataset.at }))), act("Download", "Download the slides", "powerpoint pptx pdf presentation present", () => slides((m) => m.openSlides($("page").dataset.at)))] : []),
    act(dark ? "Sun" : "Moon", `Use the ${dark ? "light" : "dark"} theme`, "appearance colour mode night", () => changeLook(KEYS.theme, dark ? "light" : "dark")),
    act("Settings", `Turn high contrast ${high ? "off" : "on"}`, "accessibility theme", () => changeLook(KEYS.contrast, high ? "normal" : "high")),
    act("Settings", `Use the ${bold ? "Calm" : "Bold"} look`, "appearance style", () => changeLook(KEYS.look, bold ? null : "bold")),
    act("Bookmark", "Your library", "saved done history continue", () => go("library"), "Page"),
    ...SECTIONS.map(([id, name, ic]) => act(ic, `${name} settings`, ALSO[id], () => openSettings(id), "Settings")),
    ...TOPICS.map(([name, html]) => act("Help", name, html.replace(/<[^>]+>/g, " "), () => openHelp(name), "Help")),
  ];
}

let index;
/** Loaded the first time somebody searches. */
const buildIndex = () => (index ??= fetch(new URL("search.json", ROOT)).then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then((all) => makeIndex(all, PAGES)));

/** Before anything is typed: where you were, then what comes next. */
function recent() {
  const done = readLessons(), here = $("page").dataset.at, info = (id) => PAGES.find((p) => p.id === id), next = nextUp()?.page;
  const was = readLibrary().history.filter((h) => h.id !== here && info(h.id)).slice(0, 5).map((h) => ({ page: info(h.id), note: opened(h) }));
  const list = next && next.id !== here && !was.some((w) => w.page === next) ? [...was, { page: next, note: "Next for you" }] : was;
  return [...list, ...PAGES.filter((p) => p.level && !done.has(p.id) && p.id !== here && !list.some((w) => w.page === p)).slice(0, 7 - list.length).map((p) => ({ page: p, note: p.group.title }))];
}

export async function openSearch() {
  const dialog = $("search-dialog");
  if (dialog.open) return;
  dialog.innerHTML = `<div class="palette-field">${icon("Search")}<input type="text" role="combobox" aria-expanded="true" aria-controls="results" aria-label="Search lessons, settings and help" placeholder="Search lessons, settings and help" autocomplete="off" spellcheck="false" autofocus><kbd>Esc</kbd></div><div id="results" role="listbox" aria-label="Results"></div><p class="palette-none" role="status"></p>`;
  const input = dialog.querySelector("input"), box = $("results"), none = dialog.querySelector(".palette-none"), all = things();
  dialog.showModal();
  let at = 0, entries = [], found = [];
  const select = (i) => {
    const options = [...box.children];
    if (!options.length) return input.removeAttribute("aria-activedescendant");
    at = (i + options.length) % options.length;
    options.forEach((o, n) => o.setAttribute("aria-selected", n === at));
    options[at].scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", options[at].id);
  };
  const choose = (option) => { if (!option) return; const it = found[+option.id.slice(7)]; dialog.close(); if (it.run) it.run(); else go(it.page.id, it.heading && slug(it.heading)); };
  const draw = () => {
    const query = input.value.trim(), other = match(all, query);
    found = query ? [...other.filter((t) => t.exact), ...rank(entries, query), ...other.filter((t) => !t.exact)] : recent();
    box.innerHTML = found.map((e, i) => {
      const inside = e.run ? `${icon(e.ic, 16)}<b>${mark(e.name, query)}</b><small>${e.kind}</small>` : `<b>${mark(e.heading || e.page.name, query)}</b><small>${esc(e.note ?? (e.heading ? `${e.page.group.title}: ${e.page.name}` : e.page.group.title))}</small>${query && e.text.trim() ? `<span>${mark(snippet(e, query), query)}</span>` : ""}`;
      return `<div role="option" id="result-${i}">${inside}</div>`;
    }).join("");
    none.textContent = found.length ? "" : query ? `Nothing found for “${query}”. Try one shorter word, such as “${COURSE.tryWord}”.` : "You have finished every lesson.";
    select(0);
  };
  input.oninput = draw;
  input.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); select(at + (e.key === "ArrowDown" ? 1 : -1)); }
    if (e.key === "Enter") { e.preventDefault(); choose(box.children[at]); }
  };
  box.onclick = (e) => choose(e.target.closest("[role=option]"));
  draw();
  try { entries = await buildIndex(); draw(); } catch { index = undefined; none.textContent = "The lessons couldn’t be loaded for searching. Check your connection and try again."; }
}
