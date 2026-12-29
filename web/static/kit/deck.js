// Decks: the slides of a lesson, a module or the whole course, and how one slide is drawn.
// A lesson with a @slides block has its slides in slides/<id>.json. Every other deck is made here, from the lesson itself.
import { CHARTS } from "../chart-list.js";
import { COURSE } from "../config.js";
import { PAGES } from "../course.js";
import { SCENES } from "../scenes.js";
import { ROOT } from "./address.js";
import { valuesOf } from "./charts.js";
import { hasDeck } from "./reader.js";
import { readSlides } from "./saved.js";
import { dress, isDark } from "./shell.js";
import { esc, slug } from "./text.js";

export const WIDE = 1920, HIGH = 1080; // every slide, on every screen
const info = (id) => PAGES.find((p) => p.id === id);

// --- a deck made from a lesson ---

const LEFT_OUT = /^(Go deeper|Sources and further reading|Official docs)$/; // sections
/** What only one course has, or what is not for a slide. */
const SKIP = "try-code, agency-demo, team-builder, framework-chooser, layer-stack, from-docs, quick-check, practice-quiz, flash-cards, details, nav, script, noscript, .links, .docs, .doors, .cards, .actions, .boxes, figure:not(.example)";
const SHOWS = "ul, ol, table, step-diagram, live-chart, pre, .remember, .maths";
const MOST = { points: 5, rows: 6, lines: 14 };

/** A formula as text: x² is x^2. For notes and for PowerPoint. */
export function mathText(el) {
  const parts = [...el.children].filter((c) => !/^annotation/.test(c.localName)), [a, b, c] = parts.map(mathText), group = (t) => (/^[\p{L}\p{N}.]*$/u.test(t) ? t : `(${t})`);
  switch (el.localName) {
    case "msup": case "mover": return b === "¯" || b === "^" || b === "~" ? `${a}${b}` : `${a}^${group(b)}`;
    case "msub": case "munder": return `${a}_${group(b)}`;
    case "msubsup": case "munderover": return `${a}_${group(b)}^${group(c)}`;
    case "mfrac": return `${group(a)}/${group(b)}`;
    case "msqrt": return `√(${parts.map(mathText).join("")})`;
    case "mspace": return " ";
    case "mtr": return `${parts.map(mathText).join(" ")} `;
    case "mo": return /^[=<>≤≥≈≠→+−×·∈∼]$/.test(el.textContent) ? ` ${el.textContent} ` : el.textContent;
    default: return parts.length ? parts.map(mathText).join("") : el.textContent;
  }
}
const tidy = (text) => text.replace(/\s+/g, " ").trim();
export function textOf(el) {
  const copy = el.cloneNode(true);
  copy.querySelectorAll("math").forEach((m) => m.replaceWith(mathText(m)));
  copy.querySelectorAll(`${SKIP}, pre`).forEach((x) => x.remove());
  return tidy(copy.textContent);
}

/** The whole text of a section, for the notes. */
function notesOf(elements) {
  const lines = [], add = (text) => { if (text) lines.push(text); };
  const walk = (el) => {
    if (el.matches(SKIP) || el.matches("pre, figure, step-diagram, live-chart")) return;
    if (el.matches("ul, ol")) [...el.children].forEach((li, i) => add(`${el.localName === "ol" ? `${i + 1}.` : "–"} ${textOf(li)}`));
    else if (el.localName === "table") el.querySelectorAll("tr:has(td)").forEach((tr) => add([...tr.children].map(textOf).filter(Boolean).join(": ")));
    else if (el.localName === "dl") el.querySelectorAll("dt").forEach((dt) => add(`${textOf(dt)}: ${textOf(dt.nextElementSibling)}`));
    else if (el.matches("div, section, blockquote") && el.querySelector("p, ul, ol, table, dl")) [...el.children].forEach(walk);
    else add(textOf(el));
  };
  elements.forEach(walk);
  return lines.join("\n");
}

const count = (text) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}\u0001]/u.test(w)).length;
/** At most three short sentences, taken from the text as they are. Formulas and code stay whole. */
function sentences(elements) {
  const keep = [], all = [];
  for (const p of elements.flatMap((e) => (e.matches("p") ? [e] : e.matches(`${SKIP}, ul, ol, table, .table, .remember`) ? [] : [...e.querySelectorAll("p")])).filter((p) => !p.closest(`${SKIP}, .remember`))) {
    const copy = p.cloneNode(true);
    copy.querySelectorAll(".m, code, kbd").forEach((x) => x.replaceWith(`\u0001${keep.push(x.outerHTML) - 1}\u0002`));
    for (const s of tidy(copy.textContent).split(/(?<=[.!?…]["”’)]*)\s+(?=["“‘(]?[\p{Lu}\p{N}\u0001])/u)) if (!/[:,;]$/.test(s) && count(s) > 2) all.push(s);
  }
  const short = all.filter((s) => count(s) <= 18).slice(0, 3), chosen = short.length ? short : all.sort((a, b) => a.length - b.length).slice(0, 1);
  return chosen.map((s) => esc(s).replace(/\u0001(\d+)\u0002/g, (_, n) => keep[n]));
}

/** Only what a slide needs: no roles, names or places to scroll. */
function clean(el) {
  const copy = el.cloneNode(true);
  for (const e of [copy, ...copy.querySelectorAll("*")]) for (const a of ["id", "role", "tabindex", "aria-label", "style"]) if (!e.closest("math")) e.removeAttribute(a);
  copy.querySelectorAll(SKIP).forEach((x) => x.remove());
  return copy;
}
/** The lines of coloured code. A colour that goes over several lines begins again on each. */
function linesOf(pre) {
  const open = [], long = pre.textContent.split("\n").some((l) => l.length > 82), copy = clean(pre).innerHTML;
  return (long ? copy.replace(/(\S) {3,}(<span[^>]*>)?(#|\/\/)/g, "$1  $2$3") : copy) // comments in a column make a long line longer
    .replace(/^\n|\s+$/g, "").split("\n").map((l) => {
    const before = open.join("");
    for (const [tag] of l.matchAll(/<\/?span[^>]*>/g)) if (tag[1] === "/") open.pop(); else open.push(tag);
    return before + l + "</span>".repeat(open.length);
  });
}
/** Shares things out over as many slides as they need. `make` gives the slide for some of them. */
function share(things, most, make) {
  const size = Math.ceil(things.length / Math.ceil(things.length / most)), out = [];
  for (let i = 0; i < things.length; ) { let n = Math.min(size, things.length - i); while (n > 1 && !fits(make(things.slice(i, i + n), i))) n--; out.push(make(things.slice(i, i + n), i)); i += n; }
  return out;
}
/** Code is shared out at an empty line when there is one, so that what belongs together stays together. */
function shareCode(lines, make) {
  const out = [], empty = (l) => !l.replace(/<[^>]*>/g, "").trim();
  for (let i = 0; i < lines.length; ) {
    while (i < lines.length && empty(lines[i])) i++;
    let n = Math.min(MOST.lines, lines.length - i); while (n > 1 && !fits(make(lines.slice(i, i + n)))) n--;
    if (i + n < lines.length) for (let k = n; k >= n / 3; k--) if (empty(lines[i + k])) { n = k; break; }
    if (n) out.push(make(lines.slice(i, i + n)));
    i += n;
  }
  return out;
}

const HEAD = { title: "", layout: "text", html: "", notes: "", dense: true };
/** The slides for one thing out of a lesson. */
function slidesFor(el, base) {
  const add = (layout, html, more) => ({ ...base, layout, html, ...more });
  if (el.localName === "step-diagram") return [add("drawing", "", { drawing: el.getAttribute("name"), heading: el.getAttribute("heading") })];
  if (el.localName === "live-chart") return [add("chart", "", { chart: el.getAttribute("name"), heading: el.getAttribute("heading") })];
  if (el.matches(".remember")) return [add("remember", `<div class="remember">${clean(el).innerHTML}</div>`)];
  if (el.localName === "table") {
    const rows = [...clean(el).querySelectorAll("tr")], head = rows[0].querySelector("th") && !rows[0].querySelector("td:not(:empty)") ? rows.shift().outerHTML : "";
    return share(rows, MOST.rows, (some) => add("table", `<table>${head ? `<thead>${head}</thead>` : ""}<tbody>${some.map((r) => r.outerHTML).join("")}</tbody></table>`));
  }
  if (el.localName === "pre") return shareCode(linesOf(el), (some) => add("code", `<pre class="code">${some.join("\n")}</pre>`));
  const list = clean(el), items = [...list.children].filter((li) => li.localName === "li" && textOf(li));
  if (!items.length) return [];
  return share(items, MOST.points, (some, from) => add("points", list.localName === "ol" ? `<ol start="${from + 1}">${some.map((li) => li.outerHTML).join("")}</ol>` : `<ul>${some.map((li) => li.outerHTML).join("")}</ul>`));
}
function sectionSlides(title, elements) {
  const found = elements.filter((e) => !e.matches(SKIP)).flatMap((e) => (e.matches(SHOWS) ? [e] : [...e.querySelectorAll(SHOWS)])).filter((e) => !e.closest(SKIP) && !e.parentElement?.closest("ul, ol, table"));
  const remember = found.filter((e) => e.matches(".remember")), first = found.find((e) => !e.matches(".remember, .maths")), base = { ...HEAD, title, notes: notesOf(elements) };
  let slides = first ? slidesFor(first, base) : [];
  if (!slides.length) {
    const said = sentences(elements), formula = found.find((e) => e.matches(".maths"));
    if (said.length) slides = [{ ...base, layout: "points", html: `<ul>${said.map((s) => `<li>${s}</li>`).join("")}</ul>` }];
    if (formula) { const html = `<div class="maths">${formula.innerHTML}</div>`, both = slides[0] && { ...slides[0], html: slides[0].html + html }; if (both && fits(both)) slides = [both]; else slides.push({ ...base, layout: "text", html }); }
  }
  slides.forEach((s, i) => { if (slides.length > 1) s.part = [i + 1, slides.length]; });
  for (const r of remember) slides.push(...slidesFor(r, { ...base, title: "Remember", notes: slides.length ? "" : base.notes }));
  return slides;
}
export function deckFromLesson(html, name) {
  const root = new DOMParser().parseFromString(html, "text/html").body, sections = [{ title: "", elements: [] }];
  root.querySelectorAll("math").forEach((m) => m.setAttribute("aria-hidden", "false"));
  for (const el of root.children) if (el.localName === "h2") sections.push({ title: textOf(el), elements: [] }); else if (el.localName !== "h1") sections.at(-1).elements.push(el);
  const [before, ...rest] = sections, lead = before.elements.find((e) => e.matches(".lead")), more = before.elements.filter((e) => e !== lead);
  const slides = [{ ...HEAD, title: name, layout: "title", html: lead ? `<p>${clean(lead).innerHTML}</p>` : "", notes: notesOf(before.elements) }];
  if (more.some((e) => e.matches(SHOWS) || e.querySelector(SHOWS))) slides.push(...sectionSlides(name, more));
  for (const { title, elements } of rest) if (!LEFT_OUT.test(title)) slides.push(...sectionSlides(title, elements));
  const question = [...root.querySelectorAll("quick-check")].at(-1);
  if (question) slides.push({ ...HEAD, title: "Check yourself", layout: "question", html: `<div class="ask"><p>${clean(question.querySelector("p")).innerHTML}</p><ul>${[...question.querySelectorAll("li")].map((li) => `<li${li.hasAttribute("right") ? ' class="yes"' : ""}>${clean(li).innerHTML}</li>`).join("")}</ul><div class="why">${clean(question.querySelector("div")).innerHTML}</div></div>` });
  return { minutes: 0, slides };
}

// --- getting decks ---

const kept = new Map();
async function load(file) { const r = await fetch(new URL(file, ROOT), { cache: "no-cache" }).catch(() => null); if (!r?.ok) throw new Error(`${file} could not be loaded`); return r; }
function lessonDeck(page) {
  if (!kept.has(page.id)) {
    const deck = (page.slides ? load(`slides/${page.id}.json`).then((r) => r.json()) : load(`chapters/${page.id}.html`).then((r) => r.text()).then(async (html) => { if (html.includes("<math")) await font('40px "STIX Two Math"'); return deckFromLesson(html, page.name); }));
    kept.set(page.id, deck); deck.catch(() => kept.delete(page.id));
  }
  return kept.get(page.id);
}
/** The lessons of a deck: one, those of its module, or all. */
export function pagesOf(scope, id) {
  const page = info(id), all = PAGES.filter(hasDeck);
  return scope === "course" ? all : scope === "module" ? all.filter((p) => p.group === page.group) : [page];
}
/** Every slide in order. In a module each lesson begins with a chapter slide, which takes the place of a title slide that only says the name. */
export async function getDeck(scope, id, { tell = () => {}, stopped = () => false } = {}) {
  await ready();
  const pages = pagesOf(scope, id), out = []; let next = 0, done = 0;
  const decks = Array(pages.length), work = async () => { while (next < pages.length && !stopped()) { const i = next++; decks[i] = await lessonDeck(pages[i]); tell(++done, pages.length); } };
  await Promise.all([1, 2, 3, 4, 5, 6].map(work));
  if (stopped()) return [];
  pages.forEach((page, i) => {
    const { minutes, slides } = decks[i], opens = slides[0].layout === "title" && slides[0].title === page.name, own = (s, n) => ({ ...s, page, minutes, first: n === 0 });
    if (scope === "lesson") out.push(...slides.map(own));
    else out.push(...[{ ...(opens ? slides[0] : HEAD), title: page.name, layout: "chapter", lesson: [i + 1, pages.length] }, ...(opens ? slides.slice(1) : slides)].map(own));
  });
  if (scope === "course") for (const s of out) if (s.lesson) { const mates = pages.filter((p) => p.group === s.page.group); s.lesson = [mates.indexOf(s.page) + 1, mates.length]; }
  return out;
}
export const nameOf = (scope, id) => [readSlides().plain ? COURSE.app.replace(/^promptuary-/, "") : COURSE.app, ...(scope === "course" ? [] : [scope === "module" ? slug(info(id).group.id) : id])].join("-");

// --- drawing a slide ---

let styles;
const font = (f) => document.fonts.load(f).catch(() => {});
/** The styles and the fonts must be there before anything is measured. */
export function ready() {
  return (styles ??= (async () => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("slides.css", import.meta.url).href });
    await new Promise((yes, no) => { link.onload = yes; link.onerror = () => no(new Error("slides.css could not be loaded")); document.head.append(link); });
    await Promise.all(['400 40px "Inter"', '700 40px "Inter"', 'italic 400 40px "Inter"', '400 32px "JetBrains Mono"', '700 32px "JetBrains Mono"'].map(font));
  })().catch((e) => { styles = undefined; throw e; }));
}
let charts;
export const loadCharts = () => (charts ? null : import("../vendor/charts.js").then((m) => { charts = m; }).catch(() => {}));

/** How often Next is pressed before the slide is over. */
export const stops = (s) => (s.drawing ? SCENES[s.drawing].steps.length : s.layout === "question" ? 2 : 1);

const image = (alt = "") => `<img src="${ROOT.pathname}favicon.svg" alt="${alt}" width="40" height="40">`;
/** A slide as an element of 1920 × 1080. Call settle() when it is in the page. */
export function drawSlide(s, { n, total }) {
  const el = document.createElement("section"), { group } = s.page, big = s.layout === "title" || s.layout === "chapter", colour = group.colour ? COURSE.colour(group.colour) : "var(--accent)";
  el.className = `slide is-${s.layout}${s.dense ? " dense" : ""}`; el.style.setProperty("--module", colour);
  el.setAttribute("role", "group"); el.setAttribute("aria-roledescription", "slide"); el.ariaLabel = `${n} of ${total}: ${s.title}`;
  const above = s.layout === "chapter" ? `Lesson ${s.lesson[0]} of ${s.lesson[1]}` : group.title;
  const body = big ? `<p class="above"><i class="mark"></i>${esc(above)}</p><h2>${esc(s.title)}</h2>${s.html ? `<div class="under">${s.html}</div>` : ""}${s.layout === "chapter" ? `<p class="module">${esc(group.title)}</p>` : ""}`
    : `${s.html ? `<div class="said">${s.html}</div>` : ""}${s.drawing ? `<step-diagram class="drawing" name="${esc(s.drawing)}" heading="${esc(s.heading)}"></step-diagram>` : ""}${s.chart ? `<live-chart class="graph" name="${esc(s.chart)}" heading="${esc(s.heading)}"></live-chart>` : ""}`;
  el.innerHTML = `${big ? "" : `<header><i class="mark"></i><h2>${esc(s.title)}</h2>${s.part ? `<span class="part">${s.part[0]} of ${s.part[1]}</span>` : ""}</header>`}<div class="body">${body}</div>
    <footer>${readSlides().plain ? "" : `${image()}<b>Promptuary</b>`}<span>${esc(COURSE.name)}</span><em>${esc(big ? "" : s.page.name)}</em><span class="number">${n}</span></footer>`;
  el.querySelectorAll(".body a").forEach((a) => { const span = document.createElement("span"); span.dataset.to = a.getAttribute("href"); span.append(...a.childNodes); a.replaceWith(span); }); // nothing leads away while presenting
  el.querySelectorAll(".ask li").forEach((li) => { li.innerHTML = `<i class="tick" aria-hidden="true"></i><span>${li.innerHTML}</span>`; });
  const demo = el.querySelector(".expect"); if (demo) demo.insertAdjacentHTML("afterbegin", "<h3>You should see</h3>");
  return el;
}

/** Makes a drawing or a chart as large as the slide allows. The stage always has the same size, so the result is the same everywhere. */
export function settle(el) {
  const d = el.querySelector(".drawing"), c = el.querySelector(".graph");
  el.classList.add("measuring"); // a size that is still changing would be measured too small
  if (d) {
    d.querySelector(".stage-scroll").removeAttribute("tabindex");
    const W = d.clientWidth, H = d.clientHeight, stage = d.stage.style, w = +stage.getPropertyValue("--w"), h = +stage.getPropertyValue("--h"), panel = d.scene.panel ? 1 : 0, beside = !!el.querySelector(".is-beside, .said");
    const below = Math.min((W - panel * 500) / w, (H - 184) / h), right = beside ? 0 : Math.min((W - 540) / w, H / h);
    d.classList.toggle("right", right > below);
    d.style.setProperty("--s", Math.min(2.7, Math.max(below, right)).toFixed(3));
    // The words in the boxes may grow as long as all of them still fit.
    for (const k of [1.4, 1.3, 1.2, 1.1, 1]) { d.style.setProperty("--k", k); if (!wordsOut(d)) break; }
    d.go(d.at);
  }
  if (c?.spec) {
    const canvas = c.querySelector(".canvas"), others = [...c.children].filter((x) => x !== canvas).reduce((n, x) => n + x.offsetHeight, 0), high = c.clientHeight - others - 32;
    canvas.style.cssText = `width:${c.clientWidth / 2}px;height:${Math.floor(high / 2)}px;margin-bottom:${Math.floor(high / 2) + 32}px`; // drawn at half the size, then shown twice as large
  }
  void el.offsetWidth; el.classList.remove("measuring");
}
/** Is a word outside its box? */
const wordsOut = (d) => [...d.querySelectorAll(".box")].some((b) => [...b.children].some((c) => c.offsetTop < 0 || c.offsetTop + c.offsetHeight > b.clientHeight + 1 || c.scrollWidth > b.clientWidth));
/** Shows step `at` of a slide. */
export function toStep(el, s, at) { if (s.drawing) el.querySelector(".drawing").go?.(at); if (s.layout === "question") el.classList.toggle("answered", at > 0); }

/** What does not fit on a slide, in words, or null. */
export function tooBig(el) {
  const body = el.querySelector(".body"), edge = el.getBoundingClientRect(), k = edge.width / WIDE, foot = el.querySelector("footer").getBoundingClientRect().top, d = el.querySelector(".drawing");
  if (body.scrollHeight > body.clientHeight + 1) return `${body.scrollHeight - body.clientHeight}px too high`;
  if (body.scrollWidth > body.clientWidth + 1) return `${body.scrollWidth - body.clientWidth}px too wide`;
  for (const e of el.querySelectorAll("header *, .said *, .body > *, .stage-scroll, .stage, .caption, .panel, .says")) {
    if (e.closest("math") && e.localName !== "math") continue;
    const r = e.getBoundingClientRect(), out = Math.max(r.right - edge.right + 40 * k, edge.left - r.left, r.bottom - foot, edge.top - r.top);
    if (r.width && out > 2 * k) return `${e.className || e.localName} sticks out ${Math.round(out / k)}px`;
  }
  if (d && wordsOut(d)) return `the words of a box in ${d.getAttribute("name")} do not fit`;
  if (d) { const stage = d.querySelector(".stage").getBoundingClientRect(), say = d.querySelector(".caption").getBoundingClientRect(); if (!d.classList.contains("right") && stage.bottom > say.top + 2) return "the drawing lies on its sentence"; }
  return null;
}

// --- a slide that nobody sees yet: for measuring, for small pictures, for print and for PowerPoint ---

let bench;
function work(s, where, use) {
  if (!bench?.isConnected) { bench = document.createElement("div"); bench.className = "deck-bench"; bench.inert = true; bench.dataset.still = ""; document.body.append(bench); }
  const el = drawSlide(s, where); bench.replaceChildren(el);
  try { if (s.drawing || s.chart) settle(el); return use(el); } finally { bench.replaceChildren(); }
}
const NOWHERE = { n: 1, total: 1 };
function fits(s) { return work({ page: PAGES[0], ...s }, NOWHERE, (el) => !tooBig(el)); }
/** What is wrong with a slide, for the check in Chrome: at every step, and with every slider at both ends. */
export function troubles(s, file = false) {
  return work(s, NOWHERE, (el) => {
    const found = [];
    if (file) { el.classList.add("for-file"); if (s.drawing || s.chart) settle(el); }
    for (let i = 0; i < stops(s); i++) { toStep(el, s, i); const t = tooBig(el); if (t) found.push(`${i ? `step ${i + 1}: ` : ""}${t}`); }
    for (const input of el.querySelectorAll(".graph input[type=range]")) for (const v of [input.min, input.max, input.defaultValue]) { input.value = v; input.dispatchEvent(new Event("input", { bubbles: true })); const t = tooBig(el); if (t) found.push(`${input.name} at ${v}: ${t}`); }
    const small = [...el.querySelectorAll(".said *, .under *, .caption p, .says, .panel li")].find((e) => !e.closest("math, .m, .tick") && [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 32);
    if (small) found.push(`${small.localName} is smaller than 32px`);
    return found;
  });
}
/** A chart as SVG text, in the theme of this moment. */
export function chartPicture(name, wide, high) {
  if (!charts) return "";
  const spec = CHARTS[name], chart = charts.init(null, isDark() ? "promptuary-dark" : "promptuary", { renderer: "svg", ssr: true, width: wide, height: high });
  chart.setOption({ ...spec.draw(valuesOf(spec)).option, animation: false, textStyle: { fontFamily: "Inter, sans-serif" } });
  const svg = chart.renderToSVGString(); chart.dispose();
  return svg;
}
/** Does something while the page has the theme of the slides, and leaves no trace: nothing is painted in between, no colour starts to fade, and the page stays where it was. `use` must not wait for anything. */
export function inTheme(theme, use) {
  const root = document.documentElement, y = scrollY;
  root.classList.add("in-costume"); dress(theme);
  try { return use(root); } finally {
    dress(null); void document.body.offsetHeight; // the old colours are back before fading is allowed again
    if (scrollY !== y) scrollTo({ top: y, behavior: "instant" });
    root.classList.remove("in-costume");
  }
}
/** Does something with a slide in the theme of the slides. `use` must not wait for anything. */
export function onBench(s, where, { theme, at = 0, file = false }, use) {
  const draw = () => work(s, where, (el) => {
    if (file) { el.classList.add("for-file"); if (s.drawing) settle(el); }
    toStep(el, s, at);
    const c = el.querySelector(".graph");
    if (c) { c.querySelectorAll(".sliders, .choices").forEach((x) => x.remove()); settle(el); const canvas = c.querySelector(".canvas"), wide = canvas.offsetWidth, high = canvas.offsetHeight; canvas.innerHTML = chartPicture(s.chart, wide, high); }
    return use(el);
  });
  return theme ? inTheme(theme, draw) : draw();
}
let made = 0;
/** A slide as HTML that stays as it is: no sliders, no elements that would start again. */
export const picture = (s, where, how) => onBench(s, where, how, (el) => {
  el.querySelectorAll("[tabindex], [role=status], [role=region]").forEach((e) => { e.removeAttribute("tabindex"); e.removeAttribute("role"); });
  el.querySelectorAll("header:has(.count), .player").forEach((e) => e.remove());
  let html = el.outerHTML.replace(/<(\/?)(?:step-diagram|live-chart)\b/g, "<$1div");
  for (const [, id] of [...html.matchAll(/<marker id="([^"]+)"/g)]) html = html.replaceAll(`"${id}"`, `"${id}-p${++made}"`).replaceAll(`#${id})`, `#${id}-p${made})`);
  return html;
});
