// Slides to keep: PowerPoint with real text, tables and shapes, and pages for the browser's own “Save as PDF”.
// Loaded only when somebody downloads. PowerPoint also needs vendor/pptx.js, which is loaded here and nowhere else.
import { COURSE } from "../config.js";
import { ROOT, publicAddress } from "./address.js";
import { getDeck, inTheme, loadCharts, mathText, nameOf, onBench, picture, stops, WIDE } from "./deck.js";

const breathe = () => new Promise((r) => setTimeout(r)); // lets the page show how far it is
/** Every slide that is written, with its step. Without `steps` a drawing shows its last step and a question its answer. */
const sheets = (deck, steps) => deck.flatMap((s, i) => { const all = stops(s); return (steps ? [...Array(all).keys()] : [all - 1]).map((at) => ({ s, at, where: { n: i + 1, total: deck.length } })); });
async function prepare({ scope, id, steps, tell, stopped }) {
  const deck = await getDeck(scope, id, { stopped, tell: (n, all) => tell(all > 1 ? `Reading the lessons: ${n} of ${all}` : "Preparing the slides…") });
  if (deck.some((s) => s.chart)) await loadCharts();
  return sheets(deck, steps);
}

// --- PDF: the browser prints one slide on each page ---
// The pages are in a frame of their own, with the theme of the slides. The course behind the print window stays as it is.

async function printFrame(theme) {
  document.querySelector(".print-frame")?.remove();
  const frame = Object.assign(document.createElement("iframe"), { className: "print-frame", tabIndex: -1, inert: true, srcdoc: '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body class="prints-slides"><div class="deck-print"></div></body></html>' });
  frame.setAttribute("aria-hidden", "true");
  await new Promise((yes) => { frame.onload = yes; document.body.append(frame); });
  const doc = frame.contentDocument, root = doc.documentElement;
  inTheme(theme, (from) => { root.className = from.className; Object.assign(root.dataset, from.dataset); }); root.classList.remove("in-costume");
  await Promise.all([...document.querySelectorAll("link[rel=stylesheet]")].map(({ href }) => new Promise((yes, no) => { const link = doc.createElement("link"); link.rel = "stylesheet"; link.onload = yes; link.onerror = () => no(new Error("a stylesheet could not be loaded")); link.href = href; doc.head.append(link); })));
  await Promise.all(['400 14px "Inter"', '700 40px "Inter"', 'italic 400 40px "Inter"', '400 32px "JetBrains Mono"', '700 32px "JetBrains Mono"'].map((f) => doc.fonts.load(f).catch(() => {})));
  return frame;
}

const PAPER = "@page{size:13.333in 7.5in;margin:0}";
export async function printDeck({ scope, id, theme, notes, steps, tell, stopped }) {
  const all = await prepare({ scope, id, steps, tell, stopped }), frame = await printFrame(theme), doc = frame.contentDocument, box = doc.querySelector(".deck-print"), below = [];
  for (let i = 0; i < all.length; i++) {
    if (stopped()) { frame.remove(); return ""; }
    if (i % 20 === 0) { tell(`Preparing the pages: ${i} of ${all.length}`); await breathe(); }
    const { s, at, where } = all[i], sheet = doc.createElement("div");
    sheet.className = notes ? "sheet noted" : "sheet"; sheet.innerHTML = picture(s, where, { theme, at });
    if (notes) { const text = doc.createElement("div"); text.className = "below"; text.textContent = s.notes; sheet.append(text); below.push(text); }
    box.append(sheet);
  }
  // Notes are as large as they can be, and never cost a second page. What is still too long ends with “…”.
  for (const b of below) { for (let size = 14; size >= 8 && b.scrollWidth > b.clientWidth + 1; size--) b.style.fontSize = `${size}px`; while (b.scrollWidth > b.clientWidth + 1 && b.textContent.length > 40) b.textContent = `${b.textContent.slice(0, Math.floor(b.textContent.length * 0.95)).trimEnd()}…`; }
  await Promise.all([...box.querySelectorAll("img")].map((img) => img.decode().catch(() => {}))); // every one: a logo that is still loading is missing on paper
  const title = document.title, win = frame.contentWindow;
  doc.head.append(Object.assign(doc.createElement("style"), { textContent: PAPER })); doc.title = document.title = nameOf(scope, id); // the browser takes the name of the file from the title
  const done = () => { win.removeEventListener("afterprint", done); document.title = title; setTimeout(() => frame.remove()); };
  win.addEventListener("afterprint", done);
  tell("The browser’s print window is open. Choose “Save as PDF” there.");
  try { win.print(); } catch (error) { done(); throw error; }
  return `${all.length} pages were ready. In the browser’s print window, “Save as PDF” is one of the printers.`;
}

// --- PowerPoint ---

const INCH = WIDE / (40 / 3), pt = (px) => Math.round((px / INCH) * 72 * 10) / 10; // 1920 of our pixels are 13.333 inches
const FONT = "Arial", MONO = "Courier New"; // on every computer, and as wide as Inter and JetBrains Mono, so what fits here fits there
const colours = new Map(), dot = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
/** Any colour the browser knows, on top of another one, as RRGGBB. */
function hex(colour, over = "#fff") {
  const key = `${colour}|${over}`;
  if (!colours.has(key)) { for (const c of [over, colour]) { dot.fillStyle = c; dot.fillRect(0, 0, 1, 1); } colours.set(key, [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()); }
  return colours.get(key);
}
const clear = (colour) => colour === "transparent" || /^rgba\(.*, ?0\)$|\/ ?0\)$/.test(colour);

let font; // pictures of charts bring their font with them
const inter = () => (font ??= fetch(new URL("fonts/inter.woff2", ROOT)).then((r) => r.blob()).then((b) => new Promise((yes, no) => { const f = new FileReader(); f.onload = () => yes(f.result); f.onerror = no; f.readAsDataURL(b); })).catch(() => { font = undefined; return ""; }));
async function png(svg, wide, high, scale) {
  const image = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try { image.src = url; await image.decode(); const c = Object.assign(document.createElement("canvas"), { width: wide * scale, height: high * scale }); c.getContext("2d").drawImage(image, 0, 0, c.width, c.height); return c.toDataURL("image/png"); } finally { URL.revokeObjectURL(url); }
}
async function chartPng(svg, wide, high) { const face = await inter(); return png(face ? svg.replace(/(<svg[^>]*>)/, `$1<style>@font-face{font-family:Inter;font-weight:100 900;src:url(${face})}</style>`) : svg, wide, high, 3); }

/** Reads one slide from the page and gives a list of what to write. Nothing here may wait: the slide is only there for this moment. */
function read(el, s, plain) {
  const out = [], edge = el.getBoundingClientRect(), paper = getComputedStyle(el).backgroundColor, back = hex(paper);
  const rect = (e) => { const r = e.getBoundingClientRect ? e.getBoundingClientRect() : e; return { x: (r.left - edge.left) / INCH, y: (r.top - edge.top) / INCH, w: r.width / INCH, h: r.height / INCH }; };
  const inside = (e, st) => { const r = e.getBoundingClientRect(), n = (k) => parseFloat(st[k]) || 0, left = n("paddingLeft") + n("borderLeftWidth"), top = n("paddingTop") + n("borderTopWidth"); return { x: (r.left - edge.left + left) / INCH, y: (r.top - edge.top + top) / INCH, w: (r.width - left - n("paddingRight") - n("borderRightWidth")) / INCH, h: (r.height - top - n("paddingBottom") - n("borderBottomWidth")) / INCH }; };
  /** The colour behind an element. Soft colours let what is below shine through. */
  const ground = (e) => { const layers = []; for (let x = e; x && x !== el.parentElement; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (!clear(c)) layers.unshift(c); } return layers.reduce((under, c) => `#${hex(c, under)}`, "#FFFFFF"); };

  function runs(node, more = {}) {
    if (node.nodeType === 3) { const st = getComputedStyle(node.parentElement), pre = /pre/.test(st.whiteSpace) && !/nowrap|line/.test(st.whiteSpace), text = pre ? node.data : node.data.replace(/\s+/g, " "); return text ? [{ text, options: { color: hex(st.color, ground(node.parentElement)), bold: +st.fontWeight >= 600, italic: st.fontStyle === "italic", fontSize: pt(parseFloat(st.fontSize)), fontFace: /Courier/.test(st.fontFamily) ? MONO : FONT, ...more } }] : []; }
    if (node.nodeType !== 1 || node.matches(".tick, .sr")) return [];
    if (node.localName === "math") { const st = getComputedStyle(node); return [{ text: mathText(node).replace(/ +/g, " ").trim(), options: { color: hex(st.color, ground(node)), fontSize: pt(parseFloat(st.fontSize)), fontFace: FONT, italic: true, ...more } }]; }
    if (node.localName === "br") return [{ text: " ", options: { ...more } }];
    const to = node.dataset.to, link = to && (/^https?:/.test(to) ? to : to[0] === "#" ? publicAddress(to.slice(1).split("/")[0]) + (to.includes("/") ? `#${to.split("/")[1]}` : "") : new URL(to, publicAddress("welcome")).href);
    return [...node.childNodes].flatMap((c) => runs(c, link ? { ...more, hyperlink: { url: link } } : more));
  }
  /** Runs as one paragraph: no spaces at its ends, and only its last run ends the line. */
  function paragraph(list, first = {}) {
    const some = list.map((r) => ({ ...r })); if (some.length) { some[0].text = some[0].text.trimStart(); some.at(-1).text = some.at(-1).text.trimEnd(); }
    const kept = some.filter((r) => r.text !== ""); if (!kept.length) kept.push({ text: " ", options: {} });
    return kept.map((r, i) => ({ text: r.text, options: { ...r.options, ...(i ? {} : first), ...(i === kept.length - 1 ? { breakLine: true } : {}) } }));
  }
  const words = (e, place, list, more = {}) => { if (list.length) out.push(["text", list, { ...place, margin: 0, valign: "top", fontFace: FONT, ...more }]); };
  /** The surface of an element: its colour, its border, or the bar on its left. */
  function surface(e, st) {
    const r = rect(e), n = (k) => parseFloat(st[k]) || 0, line = n("borderTopWidth") && n("borderLeftWidth") && !clear(st.borderTopColor), bar = !line && n("borderLeftWidth");
    if (!clear(st.backgroundColor) || line) {
      const round = Math.min(n("borderTopRightRadius") / INCH, r.h / 2, r.w / 2);
      out.push(["shape", round ? "roundRect" : "rect", { ...r, ...(round ? { rectRadius: round } : {}), fill: clear(st.backgroundColor) ? { type: "none" } : { color: hex(ground(e)) }, line: line ? { color: hex(st.borderTopColor, paper), width: pt(n("borderTopWidth")), dashType: st.borderTopStyle === "dashed" ? "dash" : st.borderTopStyle === "dotted" ? "sysDot" : "solid" } : { type: "none" } }]);
    }
    if (bar) out.push(["shape", "rect", { x: r.x, y: r.y, w: bar / INCH, h: r.h, fill: { color: hex(st.borderLeftColor, paper) }, line: { type: "none" } }]);
  }
  function list(e, level = 0) {
    const gap = pt(parseFloat(getComputedStyle(e).rowGap) || 0), from = e.start ?? 1;
    return [...e.children].flatMap((li, i) => {
      const deeper = [...li.children].filter((c) => /^[UO]L$/.test(c.tagName)), own = [...li.childNodes].filter((c) => !deeper.includes(c)).flatMap((c) => runs(c));
      return [...paragraph(own, { bullet: e.localName === "ol" ? { type: "number", numberStartAt: from + i, indent: pt(56) } : { indent: pt(44) }, ...(level ? { indentLevel: level } : {}), paraSpaceAfter: gap || 4 }), ...deeper.flatMap((d) => list(d, level + 1))];
    });
  }
  function table(e) {
    const rows = [...e.rows], first = [...rows[0].cells], line = { type: "solid", pt: 0.75, color: hex(getComputedStyle(first[0]).borderBottomColor, paper) };
    out.push(["table", rows.map((r) => [...r.cells].map((c) => { const got = paragraph(runs(c)).map(({ text, options: { breakLine: _, ...o } }) => ({ text, options: o })); return { text: got, options: { fill: { color: hex(ground(c)) }, valign: "top", border: [line, line, line, line], margin: [0.08, 0.14, 0.08, 0.16] } }; })), { ...rect(e), colW: first.map((c) => rect(c).w), rowH: rows.map((r) => rect(r).h), fontFace: FONT, autoPage: false }]);
  }
  function code(e, st) {
    const lines = [[]];
    for (const r of runs(e)) r.text.split("\n").forEach((part, i) => { if (i) lines.push([]); if (part) lines.at(-1).push({ text: part, options: r.options }); });
    surface(e, st);
    words(e, inside(e, st), lines.flatMap((l) => (l.length ? l : [{ text: " ", options: { fontFace: MONO, fontSize: pt(parseFloat(st.fontSize)) } }]).map((r, i, all) => ({ text: r.text, options: { ...r.options, ...(i === all.length - 1 ? { breakLine: true } : {}) } }))), { lineSpacing: pt(parseFloat(st.lineHeight)) });
  }
  /** A drawing as shapes that can be moved and changed. */
  function drawing(d) {
    const stage = d.querySelector(".stage"), o = rect(stage), k = o.w / +stage.style.getPropertyValue("--w"), X = (x) => o.x + x * k, Y = (y) => o.y + y * k;
    d.lines.forEach((l, n) => {
      const st = getComputedStyle(d.paths[n]), [x1, y1, ...more] = l.d.match(/-?[\d.]+(?:e-?\d+)?/g).map(Number), [x2, y2] = more.slice(-2), line = { color: hex(st.stroke, paper), width: pt(parseFloat(st.strokeWidth) * k * INCH), ...(l.arrow ? { endArrowType: "triangle" } : {}) };
      if (more.length === 2) out.push(["shape", "line", { x: X(Math.min(x1, x2)), y: Y(Math.min(y1, y2)), w: Math.abs(x2 - x1) * k, h: Math.abs(y2 - y1) * k, flipH: x2 < x1, flipV: y2 < y1, line }]);
      else {
        const [mx, my] = more, xs = [x1, x2, (x1 + 2 * mx + x2) / 4], ys = [y1, y2, (y1 + 2 * my + y2) / 4], left = Math.min(...xs), top = Math.min(...ys);
        out.push(["shape", "custGeom", { x: X(left), y: Y(top), w: Math.max(0.01, (Math.max(...xs) - left) * k), h: Math.max(0.01, (Math.max(...ys) - top) * k), line, points: [{ x: (x1 - left) * k, y: (y1 - top) * k, moveTo: true }, { x: (x2 - left) * k, y: (y2 - top) * k, curve: { type: "quadratic", x1: (mx - left) * k, y1: (my - top) * k } }] }]);
      }
    });
    for (const b of d.querySelectorAll(".box")) {
      const st = getComputedStyle(b), after = getComputedStyle(b, "::after"), sign = after.content.replace(/^"|"$/g, "");
      surface(b, st);
      const inner = rect(b); out.push(["text", [...b.children].flatMap((c) => paragraph(runs(c), { align: "center" })), { ...inner, margin: 0, align: "center", valign: "middle", fontFace: FONT }]);
      if (sign && after.content !== "none" && after.display !== "none") { const size = parseFloat(after.width) / INCH; out.push(["text", [{ text: sign, options: { bold: true, color: hex(after.color), fontSize: pt(parseFloat(after.fontSize)) } }], { shape: "roundRect", rectRadius: 0.04, x: inner.x + inner.w - size * 0.6, y: inner.y + inner.h - size * 0.6, w: size, h: size, margin: 0, align: "center", valign: "middle", fontFace: FONT, fill: { color: hex(after.backgroundColor) }, line: { color: hex(after.borderTopColor), width: 1 } }]); }
    }
    for (const l of d.querySelectorAll(".line-label, .packet:not([hidden])")) { const st = getComputedStyle(l), r = rect(l), box = l.matches(".packet"); out.push(["text", paragraph(runs(l)), { ...r, x: r.x - 0.05, w: r.w + 0.1, margin: 0, align: "center", valign: "middle", fontFace: FONT, wrap: false, fill: { color: hex(ground(l)) }, ...(box ? { line: { color: hex(st.borderTopColor, paper), width: 1 } } : {}) }]); }
    const panel = d.querySelector(".panel"); if (panel) { surface(panel, getComputedStyle(panel)); [...panel.querySelectorAll("p, li")].forEach(walk); }
    walk(d.querySelector(".caption p[role=status]"));
  }
  function walk(e) {
    const st = getComputedStyle(e);
    if (st.display === "none" || st.visibility === "hidden") return;
    if (e.matches(".tick")) { const done = el.matches(".answered") && e.parentElement.matches(".yes"); out.push(["text", [{ text: done ? "✓" : " ", options: { bold: true, fontSize: 13, color: back } }], { ...rect(e), shape: "ellipse", margin: 0, align: "center", valign: "middle", fill: done ? { color: hex(st.backgroundColor, paper) } : { type: "none" }, line: { color: hex(st.borderTopColor, paper), width: 1.5 } }]); return; }
    if (e.localName === "img") { out.push(["image", "logo", rect(e)]); return; }
    if (e.matches(".drawing")) return drawing(e);
    if (e.matches(".graph")) { const c = e.querySelector(".canvas"); out.push(["image", { svg: c.innerHTML, wide: c.offsetWidth, high: c.offsetHeight, alt: s.heading }, rect(c)]); return walk(e.querySelector(".says")); }
    if (e.localName === "table") return table(e);
    if (e.localName === "pre") return code(e, st);
    if (/^[UO]L$/.test(e.tagName) && !e.closest(".ask, .panel")) { const r = rect(e); return words(e, r, list(e)); }
    surface(e, st);
    if ([...e.children].some((c) => !c.closest("math, .m") && !/^inline/.test(getComputedStyle(c).display) && !c.matches(".tick, .mark"))) return [...e.children].forEach(walk);
    const place = inside(e, st), mark = e.querySelector(":scope > .mark");
    if (mark) { surface(mark, getComputedStyle(mark)); const r = rect(mark), by = r.x + r.w + 0.14 - place.x; place.x += by; place.w -= by; }
    const got = runs(e); if (!got.length) return;
    words(e, { ...place, w: place.w + (e.closest("footer") ? 0.12 : 0.02) }, paragraph(got), { lineSpacingMultiple: Math.round((parseFloat(st.lineHeight) / parseFloat(st.fontSize) / 1.15) * 100) / 100 || 1, ...(e.closest("footer") ? { valign: "middle", wrap: false } : {}) });
  }
  for (const part of el.querySelectorAll(":scope > header > *, :scope > .body > *, :scope > footer > *")) walk(part);
  const foot = rect(el.querySelector("footer")); out.push(["shape", "line", { x: foot.x, y: foot.y, w: foot.w, h: 0, line: { color: hex(getComputedStyle(el.querySelector("footer")).borderTopColor, paper), width: 1 } }]);
  if (s.first && !plain) { const body = rect(el.querySelector(".body")), url = publicAddress(s.page.id); out.push(["text", [{ text: url.replace(/^https?:\/\//, "").replace(/\/$/, ""), options: { hyperlink: { url }, color: hex(getComputedStyle(el).getPropertyValue("--accent-ink").trim() || "#000") } }], { x: body.x + 40 / INCH, y: foot.y - 0.52, w: 8, h: 0.36, margin: 0, fontFace: FONT, fontSize: 16, valign: "middle" }]); }
  return { back, out };
}

/** PptxGenJS writes the settings of a paragraph once for every piece of text. A second one would end the bullet, so only the first may stay. */
export const onePerParagraph = (xml) => xml.replace(/<a:p>([\s\S]*?)<\/a:p>/g, (_, inner) => { let seen = false; return `<a:p>${inner.replace(/<a:pPr\b[^>]*?(?:\/>|>[\s\S]*?<\/a:pPr>)/g, (props) => { if (seen) return ""; seen = true; return props; })}</a:p>`; });

export async function makePptx({ scope, id, theme, steps, plain, tell, stopped }) {
  tell("Loading the PowerPoint maker…");
  const { JSZip, PptxGenJS } = await import("../vendor/pptx.js"), all = await prepare({ scope, id, steps, tell, stopped }), deck = new PptxGenJS();
  if (stopped()) return "";
  deck.defineLayout({ name: "WIDE", width: 40 / 3, height: 7.5 }); deck.layout = "WIDE";
  deck.title = document.querySelector("#page h1")?.textContent ?? COURSE.name; if (scope !== "lesson") deck.title = scope === "module" ? all[0].s.page.group.title : plain ? COURSE.name : `Promptuary ${COURSE.name}`;
  deck.author = deck.company = plain ? COURSE.name : "Promptuary"; deck.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const logo = await fetch(new URL("favicon.svg", ROOT)).then((r) => r.text()).then((svg) => png(svg.replace(/<svg(?![^>]*\swidth=)/, '<svg width="96" height="96"'), 96, 96, 2));
  for (let i = 0; i < all.length; i++) {
    if (stopped()) return "";
    if (i % 10 === 0) { tell(`Writing slide ${i + 1} of ${all.length}`); await breathe(); }
    const { s, at, where } = all[i], { back, out } = onBench(s, where, { theme, at, file: true }, (el) => read(el, s, plain)), slide = deck.addSlide();
    slide.background = { color: back };
    for (const [kind, what, options] of out) {
      if (kind === "text") slide.addText(what, options); else if (kind === "table") slide.addTable(what, options); else if (kind === "shape") slide.addShape(what, options);
      else slide.addImage({ data: what === "logo" ? logo : await chartPng(what.svg, what.wide, what.high), altText: what === "logo" ? "Promptuary" : what.alt, ...options });
    }
    if (s.notes) slide.addNotes(s.notes);
  }
  tell("Packing the file…"); await breathe();
  const zip = await JSZip.loadAsync(await deck.write({ outputType: "arraybuffer" }));
  for (const name of Object.keys(zip.files)) if (/^ppt\/slides\/slide\d+\.xml$/.test(name)) zip.file(name, onePerParagraph(await zip.file(name).async("string")));
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  if (stopped()) return "";
  const name = `${nameOf(scope, id)}.pptx`, link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  return `${name} is downloaded: ${all.length} slides.`;
}
