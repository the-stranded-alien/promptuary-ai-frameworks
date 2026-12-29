// The reading tools of a lesson: save, listen, summarise, translate, share. Nothing leaves the device.
// Summaries and translations use the AI that is built into some browsers. A lesson is complete without it.
import { COURSE, KEYS } from "../config.js";
import { PAGES } from "../course.js";
import { icon } from "../icons.js";
import { saveButton } from "./library.js";
import { get, readSpeech } from "./saved.js";
import { isDressed, openSettings, toast } from "./shell.js";
import { esc } from "./text.js";

const page = document.getElementById("page");
export const LANGUAGES = [["es", "Spanish"], ["fr", "French"], ["de", "German"], ["hi", "Hindi"], ["ja", "Japanese"], ["ko", "Korean"], ["zh", "Chinese"], ["pt", "Portuguese"], ["it", "Italian"], ["nl", "Dutch"], ["ru", "Russian"], ["ar", "Arabic"], ["tr", "Turkish"], ["vi", "Vietnamese"], ["bn", "Bengali"]];
export const canAI = () => ({ summarise: "Summarizer" in window, translate: "Translator" in window });
export const isAI = () => get(KEYS.ai) !== "off";
export const language = () => LANGUAGES.find(([code]) => code === get(KEYS.language)) ?? LANGUAGES[0];

/** Every lesson can be presented as slides. Another page can when slides were written for it. */
export const hasDeck = (p) => p.level > 0 || !!p.slides;
/** The slides are only fetched when somebody uses them. */
export async function slides(open) {
  try { await open(await import("./slides.js")); } catch (error) { console.warn(error); toast("The slides couldn’t be loaded. Check your connection and try again."); }
}

/** `full` is for lessons. A list of lessons or a quiz can only be saved and shared. */
export function readerBar(id, full) {
  const { summarise, translate } = canAI(), tool = (act, ic, text, more = "") => `<button class="tool ${more}" data-tool="${act}">${icon(ic, 16)}<b>${text}</b></button>`;
  return `<div class="reader" role="group" aria-label="Reading tools">${saveButton(id)}${full && "speechSynthesis" in window ? `${tool("listen", "Speak", "Listen")}<button class="tool" data-tool="stop" aria-label="Stop reading aloud" hidden>${icon("X", 16)}</button>` : ""}${full && isAI() && summarise ? tool("summarise", "Sparkle", "Summarise", "ai") : ""}${full && isAI() && translate ? tool("translate", "Translate", "", "ai") : ""}<span class="gap"></span>${hasDeck(PAGES.find((p) => p.id === id)) ? tool("slides", "Slides", "Slides") : ""}${tool("share", "Link", "Share")}<button class="tool" data-tool="reading" aria-label="Fonts and text size">${icon("Reading", 16)}</button></div><div class="reader-says" role="status"></div>`;
}
const button = (act) => page.querySelector(`[data-tool=${act}]`);
const label = (act, ic, text) => { const b = button(act); if (b) b.innerHTML = `${icon(ic, 16)}<b>${text}</b>`; };
export function paintReader() { if (button("translate")) { label("translate", "Translate", original.size ? "Show the original" : `Translate: ${language()[1]}`); button("translate").setAttribute("aria-pressed", original.size > 0); } }

// --- listen: one paragraph after another. Code, formulas and drawings are left out ---

let reading = 0, state = "off";
function show(next) {
  state = next;
  label("listen", next === "on" ? "Pause" : next === "paused" ? "Play" : "Speak", next === "on" ? "Pause" : next === "paused" ? "Go on" : "Listen");
  if (button("stop")) button("stop").hidden = next === "off";
}
export function stopReading() { reading++; window.speechSynthesis?.cancel(); page.querySelector(".being-read")?.classList.remove("being-read"); show("off"); }
function say(text, done) {
  const speech = new SpeechSynthesisUtterance(text), { voice, rate } = readSpeech(), voices = speechSynthesis.getVoices(), want = page.lang || "en", here = voices.filter((v) => v.localService && v.lang.startsWith(want));
  // Some voices send the text to a server. Without a choice, take one that works on the device.
  speech.voice = (want === "en" && voices.find((v) => v.voiceURI === voice)) || (here.find((v) => v.default) ?? here[0] ?? null);
  speech.lang = speech.voice?.lang ?? want; speech.rate = rate; speech.onend = speech.onerror = done;
  speechSynthesis.speak(speech);
}
addEventListener("read-aloud", (e) => { stopReading(); say(e.detail); }); // "Try it", in Settings
const blocks = () => [...page.querySelectorAll(":scope > :is(h1,h2,h3,p,ul,ol):not(.facts,.needs,.links,.done-row,.shelf)")].flatMap((el) => (/^[UO]L$/.test(el.tagName) ? [...el.children] : [el]));
const wordsOf = (el) => { const words = el.cloneNode(true); words.querySelectorAll("math").forEach((m) => m.replaceWith(m.children.length < 3 && m.textContent.length < 4 ? m.textContent : " formula ")); return words.textContent; };
function listen() {
  if (state === "on") { speechSynthesis.pause(); return show("paused"); }
  if (state === "paused") { speechSynthesis.resume(); return show("on"); }
  stopReading();
  const mine = reading, parts = blocks(); show("on");
  const next = () => {
    if (mine !== reading) return;
    page.querySelector(".being-read")?.classList.remove("being-read");
    const el = parts.shift();
    if (!el) return stopReading();
    el.classList.add("being-read"); say(wordsOf(el), next);
  };
  next();
}

// --- AI on the device ---

let work = null; // what is running, so that it can be stopped
const status = (html) => { const box = page.querySelector(".reader-says"); if (box) box.innerHTML = html; };
/** Some browsers never answer. After four seconds that counts as no. */
const ready = async (ask) => (await Promise.race([ask, new Promise((r) => setTimeout(r, 4000, "unavailable"))])) !== "unavailable";
async function run(what, job) {
  work?.abort();
  const mine = (work = new AbortController()), { signal } = mine, tell = (text) => { if (work === mine) status(`<p class="busy"><span>${esc(text)}</span><button class="btn" data-tool="cancel">Stop</button></p>`); };
  tell(`${what}…`);
  const monitor = (m) => m.addEventListener("downloadprogress", (e) => tell(e.loaded < 1 ? `Getting the AI model. This happens once: ${Math.round(e.loaded * 100)}%` : `${what}…`));
  try { await job({ signal, monitor }); if (work === mine && page.querySelector(".busy")) status(""); } catch (e) { if (work === mine) status(e.name === "AbortError" ? "" : `<p>${esc(e.words ?? "That didn’t work on this device. The lesson is complete without it.")}</p>`); } finally { if (work === mine) work = null; }
}
const sorry = (words) => Object.assign(new Error(words), { words });

const summarise = () => run("Summarising on your device", async ({ signal, monitor }) => {
  const options = { type: "key-points", format: "plain-text", length: "medium", expectedInputLanguages: ["en"], outputLanguage: "en" };
  if (!(await ready(window.Summarizer.availability(options)))) throw sorry("Summaries aren’t available on this device.");
  const model = await window.Summarizer.create({ ...options, sharedContext: `A lesson from a free course, called ${page.querySelector("h1").textContent}.`, monitor, signal });
  try {
    const parts = [""]; // a model can only read so much at once
    for (const text of blocks().map(wordsOf)) if ((parts.at(-1) + text).length > 9000) parts.push(text); else parts[parts.length - 1] += `\n\n${text}`;
    const found = []; for (const text of parts) found.push(await model.summarize(text, { signal }));
    const lines = found.join("\n").split("\n").map((l) => l.replace(/^\s*[-*•]\s*/, "").replaceAll("**", "").trim()).filter(Boolean);
    status(`<aside class="summary" aria-label="Summary"><p><b>Summary</b><button class="pr-icon-btn" data-tool="close" aria-label="Close the summary" data-tooltip="Close">${icon("X", 16)}</button></p><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul><small>Written on your device by AI. Check it before you rely on it.</small></aside>`);
  } finally { model.destroy?.(); }
});

/** The words of the lesson as they were, by text node. Empty when the lesson is not translated. */
const original = new Map();
function putBack() { for (const [node, text] of original) node.data = text; original.clear(); page.removeAttribute("lang"); page.querySelectorAll("[dir=auto]").forEach((e) => e.removeAttribute("dir")); paintReader(); }
const SKIP = "code, pre, kbd, math, .m, .example, .codebox, .code, .maths, .links, .reader, .reader-says, .facts, .next, .done-row, .contents, step-diagram, live-chart, quick-check, practice-quiz, flash-cards, try-code, agency-demo, layer-stack, team-builder, framework-chooser, script, noscript";
/** Every piece of prose. Code, formulas, drawings and questions are never translated. */
export function prose() {
  const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT, (n) => (/\p{L}{2}/u.test(n.data) && !n.parentElement.closest(SKIP) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT)), found = [];
  while (walk.nextNode()) found.push(walk.currentNode);
  return found;
}
const translate = () => (original.size ? (work?.abort(), putBack()) : run(`Translating into ${language()[1]}`, async ({ signal, monitor }) => {
  const [code, name] = language(), pair = { sourceLanguage: "en", targetLanguage: code };
  if (!(await ready(window.Translator.availability(pair)))) throw sorry(`Translating into ${name} isn’t available on this device.`);
  const model = await window.Translator.create({ ...pair, monitor, signal });
  stopReading();
  try {
    for (const node of prose()) {
      const text = node.data, [, before, words, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/), done = await model.translate(words, { signal });
      if (signal.aborted || !node.isConnected) return;
      original.set(node, text); node.data = before + done + after; node.parentElement.closest("p, li, h1, h2, h3, td, th, dt, dd")?.setAttribute("dir", "auto");
      if (original.size === 1) { page.lang = code; paintReader(); }
    }
    status("<p>Translated on your device by AI. Code, drawings and questions stay in English.</p>");
  } finally { model.destroy?.(); }
}));

// --- share ---

async function share() {
  const link = document.querySelector("link[rel=canonical]").href;
  if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ title: `${page.querySelector("h1").textContent} · Promptuary ${COURSE.name}`, url: link }); } catch { /* changed their mind */ } return; }
  try { await navigator.clipboard.writeText(link); toast("The link is copied."); } catch { toast("The browser didn’t allow copying. Copy the link from the address bar."); }
}

const TOOLS = { listen, stop: stopReading, summarise, translate, share, slides: () => slides((m) => m.openSlides(page.dataset.at)), close: () => status(""), cancel: () => { work?.abort(); status(""); }, reading: () => openSettings("reading") };
page.addEventListener("click", (e) => TOOLS[e.target.closest("[data-tool]")?.dataset.tool]?.());

/** Before another lesson is drawn. */
export function leaveReader() { work?.abort(); work = null; stopReading(); original.clear(); page.removeAttribute("lang"); }

// --- how far you have read ---

const line = document.createElement("i");
line.className = "read-line"; line.setAttribute("aria-hidden", "true"); document.querySelector(".top").append(line);
export function paintLine() { const all = document.documentElement.scrollHeight - innerHeight; line.style.transform = `scaleX(${page.dataset.at === "welcome" || page.dataset.at === "library" || all < 200 ? 0 : Math.min(1, scrollY / all)})`; }
addEventListener("scroll", paintLine, { passive: true });
addEventListener("resize", paintLine);

// --- print: always light and calm, whatever is on the screen. Slides have a theme of their own (download.js) ---

let screen_;
addEventListener("beforeprint", () => { if (isDressed()) return; const root = document.documentElement; screen_ = [root.className, root.dataset.look]; root.className = "js"; root.dataset.look = "calm"; });
addEventListener("afterprint", () => { const root = document.documentElement; if (screen_) [root.className, root.dataset.look] = screen_; screen_ = null; });
