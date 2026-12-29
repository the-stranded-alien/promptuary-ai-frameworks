// Slides: the dialog, presenting, and the speaker window. Loaded only when somebody presses Slides.
// How a deck is made and a slide is drawn is in deck.js, PowerPoint and print are in download.js.
import { COURSE, KEYS } from "../config.js";
import { PAGES } from "../course.js";
import { icon } from "../icons.js";
import { to } from "./address.js";
import { drawSlide, getDeck, HIGH, loadCharts, pagesOf, picture, ready, settle, stops, toStep, WIDE } from "./deck.js";
import { readSlides, set, SLIDE_THEMES, still } from "./saved.js";
import { closeOnBackdrop, dress, row, segments, title, toast } from "./shell.js";
import { esc } from "./text.js";

const info = (id) => PAGES.find((p) => p.id === id);
const keep = (change) => { if (!set(KEYS.slides, JSON.stringify({ ...readSlides(), ...change }))) toast("This browser won’t save settings, so this lasts until you close the page."); };
const NAMES = { light: "Light", dark: "Dark", sepia: "Sepia" }, ICONS = { light: "Sun", dark: "Moon", sepia: "Sepia" };

// --- the dialog: present or download ---

export function openSlides(id) {
  const dialog = document.createElement("dialog"), page = info(id), mates = pagesOf("module", id), all = pagesOf("course", id), now = readSlides();
  let scope = "lesson", stop = null;
  dialog.className = "slides-dialog"; dialog.setAttribute("aria-labelledby", "slides-title");
  dialog.innerHTML = `${title("slides-title", "Slides", esc(page.name))}<div class="slides-body">
    ${segments("scope", "Which lessons", scope, [["lesson", "This lesson"], ["module", "This module"], ["course", "Whole course"]])}<p class="hint" id="slides-scope"></p>
    ${row("Theme", "Only for the slides. The course keeps its own.", segments("slide-theme", "Theme of the slides", now.theme, SLIDE_THEMES.map((t) => [t, NAMES[t]])))}
    <label class="set-row"><div><b>Hide Promptuary branding</b><p>No logo and no Promptuary name, when you present and in downloads.</p></div><input type="checkbox" role="switch" class="switch" name="plain" ${now.plain ? "checked" : ""}></label>
    <h3>Present</h3><div class="press"><button class="btn main" data-do="present">${icon("Play", 16)}Present</button><span class="hint">Next: → · Notes: N · Close: Esc</span></div>
    <h3>Download</h3>
    <label class="set-row"><div><b>One slide for each step</b><p>Otherwise a drawing shows its last step, and a question its answer.</p></div><input type="checkbox" role="switch" class="switch" name="steps" ${now.steps ? "checked" : ""}></label>
    <label class="set-row"><div><b>Notes below each slide</b><p>In the PDF. PowerPoint always has them as speaker notes.</p></div><input type="checkbox" role="switch" class="switch" name="notes" ${now.notes ? "checked" : ""}></label>
    <div class="press"><button class="btn" data-do="pptx">${icon("Download", 16)}PowerPoint</button><button class="btn" data-do="pdf">${icon("Download", 16)}Save as PDF…</button></div>
    <div class="says-so"><span role="status"></span><button class="btn" data-do="stop" hidden>Stop</button></div></div>`;
  document.body.append(dialog);
  const say = (text) => { dialog.querySelector(".says-so [role=status]").textContent = text; }, find = (what) => dialog.querySelector(`[data-do=${what}]`);
  const paint = () => {
    const pages = scope === "lesson" ? [page] : scope === "module" ? mates : all, own = pages.filter((p) => p.slides), minutes = own.reduce((n, p) => n + p.slides, 0);
    dialog.querySelector("#slides-scope").textContent = scope === "lesson" ? (minutes ? `Written by hand, planned for ${minutes} minutes.` : "Made from the text of the lesson.") : `${pages.length} lessons${scope === "module" ? ` of ${page.group.title}` : ""}, in order.${minutes ? ` Planned: ${minutes} minutes for the ${own.length} written by hand.` : ""}${scope === "course" ? " Present one lesson or one module at a time." : ""}`;
    find("present").disabled = scope === "course" || !!stop; for (const b of ["pptx", "pdf"]) find(b).disabled = !!stop; find("stop").hidden = !stop;
  };
  async function download(kind) {
    let over = false; stop = () => { over = true; }; paint(); find("stop").focus(); say("Preparing the slides…");
    try {
      const { theme, notes, steps, plain } = readSlides(), { makePptx, printDeck } = await import("./download.js");
      const result = await (kind === "pptx" ? makePptx : printDeck)({ scope, id, theme, notes, steps, plain, tell: say, stopped: () => over || !dialog.isConnected });
      say(over ? "Stopped. Nothing was downloaded." : result);
    } catch (error) { console.warn(error); say(`${kind === "pptx" ? "The PowerPoint file" : "The PDF"} couldn’t be made. Check your connection and try again, or choose fewer lessons.`); }
    stop = null; paint(); if (dialog.open) find(kind).focus();
  }
  dialog.addEventListener("change", (e) => {
    if (e.target.name === "scope") { scope = e.target.value; paint(); }
    if (e.target.name === "slide-theme") keep({ theme: e.target.value });
    if (["steps", "notes", "plain"].includes(e.target.name)) keep({ [e.target.name]: e.target.checked });
  });
  dialog.addEventListener("click", (e) => {
    const what = e.target.closest("[data-do]")?.dataset.do;
    if (what === "present") { dialog.close(); present({ scope, id }); } else if (what === "stop") stop?.(); else if (what) download(what);
  });
  dialog.addEventListener("close", () => { stop?.(); dialog.remove(); });
  closeOnBackdrop(dialog); paint();
  ready().then(() => { dialog.showModal(); find("present").focus(); }, () => { dialog.remove(); toast("The slides couldn’t be loaded. Check your connection and try again."); });
}

// --- presenting ---

const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), two = (n) => String(n).padStart(2, "0"); return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ""}${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`; };
let running = null; // only one at a time

export async function present({ scope, id, slide = 1, clean = false }) {
  if (running) return;
  scope = scope === "module" ? "module" : "lesson";
  running = {};
  const y = scrollY, dialog = document.createElement("dialog"), tool = (act, ic, text) => `<button class="pr-icon-btn" data-act="${act}" aria-label="${text}" data-tooltip="${text}">${icon(ic, 16)}</button>`;
  let deck = [], i = 0, at = 0, typed = "", theme = readSlides().theme, speaker = null, inline = false, begun = Date.now(), paused = 0, over = false;

  dialog.className = "deck"; dialog.ariaLabel = `Slides: ${scope === "module" ? info(id).group.title : info(id).name}`;
  dialog.innerHTML = `<div class="show" tabindex="-1"><div class="place"><div class="scaled"></div><div class="wait" role="status"><p>Preparing the slides…</p></div><div class="blackout" hidden></div></div><aside class="notes-here" aria-label="Speaker notes" hidden></aside>
    ${clean ? "" : `<div class="deck-controls" role="group" aria-label="Slide controls">${tool("back", "Back", "Back")}<span class="where-at"></span>${tool("next", "Next", "Next")}<hr>${tool("overview", "Overview", "Overview")}${tool("speaker", "Notes", "Speaker window")}${tool("theme", ICONS[theme], "Change the theme")}${tool("full", "FullScreen", "Full screen")}${tool("close", "X", "Close the slides")}</div>`}
    <div class="overview" role="region" aria-label="All slides" hidden></div><p class="sr" role="status"></p></div>`;
  document.body.append(dialog);
  const $ = (what) => dialog.querySelector(what), show = $(".show"), place = $(".place"), scaled = $(".scaled"), overview = $(".overview"), black = $(".blackout"), current = () => deck[i], where = (n) => ({ n: n + 1, total: deck.length });
  if (still()) scaled.dataset.still = "";

  // The stage keeps its size and is scaled as a whole.
  const fit = () => { const k = Math.min(place.clientWidth / WIDE, place.clientHeight / HIGH); scaled.style.transform = `translate(${(place.clientWidth - WIDE * k) / 2}px, ${(place.clientHeight - HIGH * k) / 2}px) scale(${k})`; };
  const size = new ResizeObserver(fit);

  function draw() {
    const s = current(), el = drawSlide(s, where(i));
    scaled.replaceChildren(el); settle(el); toStep(el, s, at);
    const q = new URLSearchParams({ present: scope, slide: i + 1, ...(clean ? { clean: 1 } : {}) });
    history.replaceState(history.state, "", `${to(id)}?${q}`); // so that a reload stays on this slide
    paint();
  }
  function paint() {
    const label = $(".where-at"); if (label) { label.textContent = typed ? `→ ${typed}` : `${i + 1} / ${deck.length}`; $("[data-act=back]").disabled = !i && !at; $("[data-act=next]").disabled = i === deck.length - 1 && at === stops(current()) - 1; }
    tellSpeaker();
  }
  const announce = (text) => { $(".show > .sr").textContent = text; };
  function go(n, step = 0) { i = Math.max(0, Math.min(deck.length - 1, n)); at = step < 0 ? stops(current()) - 1 : step; draw(); announce(`Slide ${i + 1} of ${deck.length}: ${current().title}`); }
  function step(by) {
    const s = current(), next = at + by;
    if (next >= 0 && next < stops(s)) { at = next; toStep(scaled.firstElementChild, s, at); if (s.layout === "question" && at) announce(`The answer: ${scaled.querySelector(".yes").textContent}. ${scaled.querySelector(".why").textContent}`); paint(); }
    else if (by > 0 && i < deck.length - 1) go(i + 1); else if (by < 0 && i) go(i - 1, -1);
  }

  // --- controls and pointer go away after two seconds without movement ---
  let resting; const wake = () => { show.classList.remove("quiet"); clearTimeout(resting); resting = setTimeout(() => show.classList.add("quiet"), 2000); };
  let last = ""; show.addEventListener("pointermove", (e) => { const now = `${e.screenX},${e.screenY}`; if (now !== last) wake(); last = now; }); // Chrome also reports a move when only the slide changed

  // --- overview ---
  let watcher;
  function toggleOverview(open = overview.hidden) {
    watcher?.disconnect(); overview.hidden = !open;
    if (!open) { overview.innerHTML = ""; show.focus(); return; }
    overview.innerHTML = `<h2 class="all">${deck.length} slides</h2><ol>${deck.map((s, n) => `<li><button data-n="${n}" ${n === i ? 'aria-current="true"' : ""}><span class="thumb" aria-hidden="true"></span>${n + 1}. ${esc(s.title)}</button></li>`).join("")}</ol>`;
    const wide = overview.querySelector(".thumb").clientWidth; overview.style.setProperty("--z", wide / WIDE);
    watcher = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) { watcher.unobserve(e.target); const n = +e.target.parentElement.dataset.n; e.target.innerHTML = picture(deck[n], where(n), {}); } }, { root: overview, rootMargin: "400px" });
    loadChartsFirst().then(() => { if (!overview.hidden) overview.querySelectorAll(".thumb").forEach((t) => watcher.observe(t)); });
    overview.querySelector("[aria-current]").focus();
  }
  const loadChartsFirst = async () => { if (deck.some((s) => s.chart)) await loadCharts(); };
  addEventListener("resize", onResize);
  function onResize() { const t = overview.querySelector(".thumb"); if (t) overview.style.setProperty("--z", t.clientWidth / WIDE); }

  // --- speaker: a window of its own, or below the slide when the browser blocks it ---
  const time = () => clock((paused || Date.now()) - begun), planned = () => (current().minutes ? `Planned for this lesson: ${current().minutes} min` : "No planned time for this lesson");
  const notes = () => (current().notes ? current().notes.split("\n").filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join("") : '<p class="none">No notes for this slide.</p>');
  const press = (act, text, main = "") => `<button class="btn ${main}" data-act="${act}">${text}</button>`;
  const ticking = setInterval(() => { for (const c of [speaker?.document.querySelector(".clock"), $(".notes-here .clock")]) if (c) c.textContent = time(); }, 500);
  function toggleSpeaker() {
    if (inline) { inline = false; $(".notes-here").hidden = true; return; }
    if (speaker && !speaker.closed) { speaker.close(); speaker = null; return; }
    speaker = window.open("", `${COURSE.app}-speaker`, "popup,width=1120,height=740");
    if (!speaker) { inline = true; $(".notes-here").hidden = false; tellSpeaker(); announce("The browser blocked the speaker window. The notes are below the slide."); return; }
    const doc = speaker.document;
    doc.documentElement.lang = "en"; doc.title = `Speaker · ${COURSE.name}`;
    doc.head.querySelectorAll("link").forEach((l) => l.remove());
    for (const { href } of document.querySelectorAll("link[rel=stylesheet]")) doc.head.append(Object.assign(doc.createElement("link"), { rel: "stylesheet", href }));
    doc.body.className = "speaker";
    doc.body.innerHTML = `<header class="bar-top"><h1></h1><span class="clock" role="timer" aria-label="Time"></span><span class="plan"></span>${press("pause", "Pause")}${press("reset", "Reset")}${press("back", "Back")}${press("next", "Next", "main")}</header>
      <main><section aria-labelledby="s1"><h2 class="label" id="s1">This slide</h2><div class="mini this"></div></section><section aria-labelledby="s2"><h2 class="label" id="s2">Next slide</h2><div class="mini after"></div></section><section aria-labelledby="s3" style="grid-column:1/-1"><h2 class="label" id="s3">Notes</h2><div class="said-aloud" role="status"></div></section></main>`;
    speaker.addEventListener("keydown", onKey); speaker.addEventListener("click", onPress); speaker.addEventListener("resize", sizeMinis);
    const mine = speaker; speaker.addEventListener("pagehide", () => { if (speaker === mine) speaker = null; });
    doc.head.lastElementChild.addEventListener("load", () => { sizeMinis(); tellSpeaker(); });
    tellSpeaker();
  }
  const sizeMinis = () => speaker?.document.querySelectorAll(".mini").forEach((m) => m.style.setProperty("--z", m.clientWidth / WIDE));
  function tellSpeaker() {
    if (inline) $(".notes-here").innerHTML = `<div class="said-aloud">${notes()}</div><div class="side"><p><span class="clock">${time()}</span></p><p>${planned()}</p><p>Next: ${esc(deck[i + 1]?.title ?? "the end")}</p>${press("pause", paused ? "Go on" : "Pause")}${press("reset", "Reset")}</div>`;
    if (!speaker || !deck.length) return;
    const doc = speaker.document, of = (what) => doc.querySelector(what); if (!of(".this")) return;
    doc.documentElement.className = document.documentElement.className; doc.documentElement.dataset.look = "calm"; doc.documentElement.dataset.facet = document.documentElement.dataset.facet;
    of("h1").textContent = `${i + 1} of ${deck.length}: ${current().title}`; of(".plan").textContent = planned(); of("[data-act=pause]").textContent = paused ? "Go on" : "Pause"; of(".said-aloud").innerHTML = notes(); of(".clock").textContent = time();
    // A copy of what is on the screen, and a picture of what comes next.
    const live = scaled.firstElementChild, copy = live.cloneNode(true), values = [...live.querySelectorAll("input")];
    copy.querySelectorAll("input").forEach((e, n) => { e.setAttribute("value", values[n].value); e.toggleAttribute("checked", values[n].checked); });
    for (const e of [copy, ...copy.querySelectorAll(":not(svg *)")]) for (const a of ["role", "tabindex", "id", "aria-label"]) e.removeAttribute(a);
    of(".this").inert = of(".after").inert = true; of(".this").innerHTML = copy.outerHTML.replace(/<(\/?)(?:step-diagram|live-chart)\b/g, "<$1div"); // plain elements: over there nothing starts by itself
    const mark = `${i}`; if (of(".after").dataset.of !== mark || of(".after").dataset.as !== theme) { of(".after").dataset.of = mark; of(".after").dataset.as = theme; const n = i + 1; if (!deck[n]) of(".after").innerHTML = ""; else Promise.resolve(deck[n].chart && loadCharts()).then(() => { if (speaker && i === n - 1) of(".after").innerHTML = picture(deck[n], where(n), {}); }); }
    sizeMinis();
  }
  scaled.addEventListener("input", () => tellSpeaker()); // a slider was moved

  // --- keys and presses, the same in both windows ---
  const ACTS = {
    next: () => step(1), back: () => step(-1), first: () => go(0), last: () => go(deck.length - 1), overview: () => toggleOverview(), speaker: toggleSpeaker, close: () => close(),
    black() { black.hidden = !black.hidden; announce(black.hidden ? "The slide is back" : "Black screen"); },
    theme() { theme = SLIDE_THEMES[(SLIDE_THEMES.indexOf(theme) + 1) % SLIDE_THEMES.length]; keep({ theme }); dress(theme); const b = $("[data-act=theme]"); if (b) b.innerHTML = icon(ICONS[theme], 16); tellSpeaker(); announce(`${NAMES[theme]} theme`); if (!overview.hidden) toggleOverview(true); },
    async full() { try { if (document.fullscreenElement) await document.exitFullscreen(); else await show.requestFullscreen(); } catch { announce("This browser doesn’t allow full screen"); } },
    pause() { if (paused) { begun += Date.now() - paused; paused = 0; } else paused = Date.now(); tellSpeaker(); }, reset() { begun = Date.now(); if (paused) paused = begun; tellSpeaker(); },
  };
  const KEYS_ = { ArrowRight: "next", " ": "next", PageDown: "next", ArrowLeft: "back", PageUp: "back", Home: "first", End: "last", f: "full", n: "speaker", o: "overview", b: "black", t: "theme" };
  function onKey(e) {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, here = e.view === window || !e.view, input = e.target.closest?.("input"), button = e.target.closest?.("button");
    if (key === "Tab") return here && wake();
    if (e.metaKey || e.ctrlKey || e.altKey) { if (key === "k") { e.preventDefault(); e.stopImmediatePropagation(); } return; } // the course's own search stays closed
    e.stopImmediatePropagation(); // and so do its other shortcuts
    if (!deck.length) { if (key === "Escape") { e.preventDefault(); close(); } return; }
    if (key === "Escape") { e.preventDefault(); if (!here) return; if (!overview.hidden) toggleOverview(false); else if (!black.hidden) ACTS.black(); else close(); return; }
    if (input && (/^(Arrow|Home$|End$)/.test(key) || (key === " " && input.type === "radio"))) return; // they move the slider, not the slide
    if (button && (key === " " || key === "Enter") && !typed) return;
    if (/^\d$/.test(key)) { typed = `${typed}${key}`.slice(-4); return paint(); }
    if (key === "Enter") { if (typed) { e.preventDefault(); const n = +typed; typed = ""; if (!overview.hidden) toggleOverview(false); if (n) go(n - 1); else paint(); } return; }
    if (typed) { typed = ""; paint(); }
    const act = KEYS_[key]; if (!act || (!here && ["full", "overview"].includes(act))) return;
    e.preventDefault();
    if (!overview.hidden && !["overview", "theme"].includes(act)) { const all = [...overview.querySelectorAll("button")], n = all.indexOf(document.activeElement); all[{ next: n + 1, back: n - 1, first: 0, last: all.length - 1 }[act]]?.focus(); return; }
    if (e.repeat && !["next", "back"].includes(act)) return;
    if (!black.hidden && ["next", "back", "first", "last"].includes(act)) black.hidden = true;
    ACTS[act]();
  }
  function onPress(e) {
    const { act, n } = e.target.closest("button")?.dataset ?? {};
    if (n !== undefined) { toggleOverview(false); return go(+n); }
    if (act && (deck.length || act === "close")) ACTS[act]();
    if (act && e.detail && e.view === window && overview.hidden && dialog.open) show.focus(); // after a press with the mouse, Space is Next again
  }
  addEventListener("keydown", onKey, true); show.addEventListener("click", onPress);
  let from = null; // swipe
  show.addEventListener("touchstart", (e) => { from = e.touches.length === 1 && !e.target.closest("input, .overview, .deck-controls, .notes-here") ? e.touches[0] : null; }, { passive: true });
  show.addEventListener("touchend", (e) => { if (!from) { wake(); return; } const t = e.changedTouches[0], dx = t.clientX - from.clientX; if (deck.length && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - from.clientY)) step(dx < 0 ? 1 : -1); else wake(); from = null; });

  // --- the end ---
  function close(stay) {
    if (over) return; over = true; running = null;
    clearInterval(ticking); clearTimeout(resting); size.disconnect(); watcher?.disconnect();
    removeEventListener("keydown", onKey, true); removeEventListener("resize", onResize); removeEventListener("popstate", away); removeEventListener("address", away); removeEventListener("pagehide", gone);
    speaker?.close(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    dress(null); if (dialog.open) dialog.close(); dialog.remove();
    if (stay !== "gone") { history.replaceState(history.state, "", to(id)); scrollTo(0, y); }
    if (!document.activeElement || document.activeElement === document.body) document.querySelector("#page [data-tool=slides]")?.focus({ preventScroll: true });
  }
  const away = () => close("gone"), gone = () => speaker?.close(); // Back in the browser leaves the slides
  addEventListener("popstate", away); addEventListener("address", away); addEventListener("pagehide", gone);
  dialog.addEventListener("cancel", (e) => e.preventDefault()); dialog.addEventListener("close", () => close());

  try {
    await ready(); if (over) return;
    dress(theme); dialog.showModal(); show.focus(); size.observe(place); if (clean) show.classList.add("quiet"); else wake();
    const slides = await getDeck(scope, id, { stopped: () => over, tell: (n, all) => { if (all > 1 && !over) $(".wait p").textContent = `Preparing the slides: ${n} of ${all} lessons`; } });
    if (over) return;
    if (!slides.length) throw new Error("no slides");
    deck = slides; $(".wait").remove(); begun = Date.now(); fit(); go((Number.isInteger(slide) ? slide : 1) - 1);
  } catch (error) {
    console.warn(error); if (over) return;
    if (!dialog.open) { close(); toast("The slides couldn’t be loaded. Check your connection and try again."); return; }
    $(".wait").innerHTML = '<p>The slides couldn’t be loaded. Check your connection and try again.</p><button class="btn" data-act="close">Close</button>'; $(".wait button").focus();
  }
}
