// The pages: opening a lesson, the list of lessons, "On this page", copying code, reading aloud.
import { COURSE } from "../config.js";
import { CHECKED, GROUPS, PAGES } from "../course.js";
import { icon } from "../icons.js";
import { go, publicAddress, read, ROOT, to } from "./address.js";
import { LiveChart } from "./charts.js";
import { StepDiagram } from "./diagram.js";
import { drawPaths } from "./paths.js";
import { doneRow, libraryPage, paintButtons } from "./library.js";
import { hasDeck, leaveReader, paintLine, paintReader, readerBar, slides } from "./reader.js";
import { readLessons, recordProgress, saveLessons } from "./saved.js";
import { openSettings, setUpShell, toast } from "./shell.js";
import { esc, slug } from "./text.js";

const page = document.getElementById("page"), menu = document.getElementById("menu"), menuButton = document.getElementById("menu-button");

// --- small teaching components ---

export const COPY = `<button class="pr-icon-btn copy" aria-label="Copy the code" data-tooltip="Copy the code">${icon("Copy")}</button>`;
addEventListener("click", async (e) => {
  const button = e.target.closest(".copy");
  if (!button) return;
  try { await navigator.clipboard.writeText(button.closest(".example, .codebox, try-code").querySelector(".code").textContent); toast("Copied."); } catch { toast("The browser didn’t allow copying. Select the code and copy it yourself."); }
});

class QuickCheck extends HTMLElement {
  connectedCallback() {
    const answers = [...this.querySelectorAll("li")].map((li) => ({ html: li.innerHTML, right: li.hasAttribute("right") }));
    const question = this.querySelector("p").innerHTML, why = this.querySelector("div").innerHTML;
    this.innerHTML = `<p>${question}</p>${answers.map((a, i) => `<button data-i="${i}">${a.html}</button>`).join("")}<div class="why" role="status"></div>`;
    this.addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (!button) return;
      const right = answers[button.dataset.i].right;
      button.className = right ? "right" : "wrong";
      this.querySelector(".why").innerHTML = right ? `Yes. ${why}` : "Not quite. Try another one.";
    });
  }
}

// --- pages ---

let current;
let extra = {}; // what only this course does: checked(info), which says what a lesson was checked with, and draw(page, id)
const place = () => read(location.href) ?? { id: "welcome" };

function drawMenu() {
  const read = readLessons();
  let part;
  const share = Math.round((PAGES.filter((p) => read.has(p.id)).length / PAGES.length) * 100);
  menu.innerHTML = `<div class="menu-progress"><p><b>Your progress</b><span>${PAGES.filter((p) => read.has(p.id)).length} of ${PAGES.length}</span></p><div class="bar" aria-hidden="true"><i style="width:${share}%"></i></div><a class="to-library" href="${to("library")}" data-id="library" ${current === "library" ? 'aria-current="page"' : ""}>${icon("Bookmark", 16)}Your library</a></div><div class="menu-list">${GROUPS.map((g) => {
    const done = g.items.filter((p) => read.has(p.id)).length, here = g.items.some((p) => p.id === current);
    const head = g.part && g.part !== part ? `<p class="menu-part">${g.part}</p>` : "";
    part = g.part;
    return `${head}<details ${here || menu.querySelector(`details[data-group="${g.title}"]`)?.open ? "open" : ""} data-group="${g.title}"><summary>${icon("Down", 16)}<b ${g.colour ? `style="--fw:${COURSE.colour(g.colour)}"` : ""}>${g.title}</b><small aria-label="${done} of ${g.items.length} done">${done}/${g.items.length}</small></summary>${g.items.map((p) => `
      <a href="${to(p.id)}" data-id="${p.id}" ${p.id === current ? 'aria-current="page"' : ""}><span>${p.name}</span>${read.has(p.id) ? `<span class="done">${icon("Check", 16)}<span class="sr">done</span></span>` : ""}</a>`).join("")}</details>`;
  }).join("")}</div>
  <div class="menu-foot"><p>${icon("Lock", 16)}Runs on your device. Nothing is uploaded.</p><p><a href="https://github.com/the-stranded-alien/${COURSE.app}" target="_blank" rel="noopener">Code on GitHub</a></p><a href="https://promptuary.in" target="_blank" rel="noopener">More Promptuary apps</a></div>`;
}

const LEVELS = ["", "Beginner", "Intermediate", "Advanced"];
/** Which lesson this is, how hard, how long, and when it was checked. */
function facts(info) {
  const { group, level, minutes, needs = [] } = info, name = (id) => esc(PAGES.find((p) => p.id === id).name), checked = extra.checked?.(info) ?? (level ? "Checked" : "");
  return `<p class="facts"><span>${esc(group.title)}${level ? `, lesson ${info.lesson} of ${group.items.length}` : ""}</span>${level ? `<span class="level l${level}">${LEVELS[level]}</span><span>${minutes} min</span>` : ""}${checked ? `<span>${checked} on ${day(CHECKED)}</span>` : ""}</p>${needs.length ? `<p class="needs"><b>Read first:</b> ${needs.map((id) => `<a href="${to(id)}">${name(id)}</a>`).join(", ")}</p>` : ""}`;
}
const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** At the end: what was corrected in this lesson, and a way to tell us about a mistake. */
function corrections({ id, name }) {
  const list = COURSE.corrections?.[id] ?? [], title = encodeURIComponent(`Mistake in: ${name}`), body = encodeURIComponent(`Lesson: ${document.querySelector("link[rel=canonical]").href}\n\nWhat is wrong:\n\n`);
  return `<div class="mistakes">${list.map(([date, what]) => `<p><b>Corrected on ${day(date)}:</b> ${esc(what)}</p>`).join("")}<p><a href="https://github.com/the-stranded-alien/${COURSE.app}/issues/new?title=${title}&body=${body}">Report a mistake</a> on GitHub.</p></div>`;
}

function contents() {
  const heads = [...page.querySelectorAll("h2")].filter((h) => !h.closest("quick-check, practice-quiz, flash-cards, agency-demo, .chooser"));
  heads.forEach((h) => (h.id = slug(h.textContent)));
  if (heads.length < 3) return;
  const nav = document.createElement("nav");
  nav.className = "contents"; nav.ariaLabel = "On this page";
  nav.innerHTML = `<b>On this page</b>${heads.map((h) => `<a href="#${h.id}">${esc(h.textContent)}</a>`).join("")}`;
  page.prepend(nav);
  followSection(heads, nav);
}

/** Marks the section you are reading in "On this page". */
let following;
function followSection(heads, nav) {
  removeEventListener("scroll", following);
  following = () => {
    const at = heads.findLast((h) => h.getBoundingClientRect().top < 140) ?? heads[0];
    const link = nav.querySelector(`a[href="#${at.id}"]`);
    if (link.hasAttribute("aria-current")) return;
    nav.querySelector("[aria-current]")?.removeAttribute("aria-current");
    link.setAttribute("aria-current", "true");
  };
  addEventListener("scroll", following, { passive: true });
  following();
}

/** A tick on links to lessons you have done, in the paths and the map. */
function markRead() { const done = readLessons(); page.querySelectorAll(":is(.path,.map) a").forEach((a) => a.parentElement.classList.toggle("is-done", done.has(read(a.href)?.id))); }

const jump = (section) => { const target = section ? page.querySelector(`[id="${CSS.escape(section)}"]`) : null; target?.scrollIntoView(); return !!target; };

export const here = () => current;
let ready = null; // the lesson that came with the page itself: { id, html }
export async function show({ again = false, y = 0 } = {}) {
  const { id, section, old } = place(), i = PAGES.findIndex((p) => p.id === id), first = !current;
  if (old) history.replaceState(history.state, "", to(id, section));
  closeMenu();
  if (id === current && !again) { if (!jump(section)) scrollTo(0, y); return; }
  leave();
  if (id === "library") { visit = null; leaveReader(); current = id; page.className = "guide"; page.dataset.at = id; delete page.dataset.fw; drawLibrary(); drawMenu(); paintLine(); document.title = `Your library · ${COURSE.name}`; scrollTo(0, 0); if (!first) page.focus({ preventScroll: true }); return; }
  const here = ready?.id === id ? ready.html : null; ready = null;
  const response = here ? null : await fetch(new URL(`chapters/${id}.html`, ROOT), { cache: "no-cache" }).catch(() => ({ ok: false }));
  const html = here ?? (response.ok ? await response.text() : `<h1>${PAGES[i].name}</h1><p class="lead">This page couldn’t be loaded. Check your connection, then reload.</p>`);
  if (id !== place().id) return; // you have already gone somewhere else
  leaveReader();
  current = id;
  drawMenu();
  const link = (p, side) => (p ? `<a class="next-link ${side}" href="${to(p.id)}"><small>${side === "back" ? "Back" : "Next"}</small>${p.name}</a>` : "<span></span>");
  const { colour, story } = PAGES[i].group;
  page.className = story ? "story" : "guide"; page.dataset.at = id;
  if (colour) { page.dataset.fw = colour; page.style.setProperty("--fw", COURSE.colour(colour)); } else delete page.dataset.fw;
  page.innerHTML = html + (id === "welcome" ? "" : doneRow(id)) + `<nav class="next" aria-label="Previous and next lesson">${link(PAGES[i - 1], "back")}${link(PAGES[i + 1], "on")}</nav>`;
  document.querySelector("link[rel=canonical]").href = publicAddress(id);
  if (id !== "welcome") {
    page.querySelector("h1").insertAdjacentHTML("beforebegin", facts(PAGES[i]));
    page.querySelector("h1 + .lead, h1").insertAdjacentHTML("afterend", readerBar(id, PAGES[i].level > 0));
    if (PAGES[i].level) page.querySelector(".done-row").insertAdjacentHTML("afterend", corrections(PAGES[i]));
  }
  // In the files, a link to a lesson is "#raft" or "#raft/how-it-works", a picture is in "img/", and a file to download in "files/".
  page.querySelectorAll('a[href^="#"]').forEach((a) => { const [lesson, part] = a.getAttribute("href").slice(1).split("/"); if (PAGES.some((p) => p.id === lesson)) a.href = to(lesson, part); });
  page.querySelectorAll('img[src^="img/"]').forEach((img) => { img.src = new URL(img.getAttribute("src"), ROOT); });
  page.querySelectorAll('a[href^="files/"]').forEach((a) => { a.href = new URL(a.getAttribute("href"), ROOT); a.download = ""; });
  extra.draw?.(page, id);
  contents();
  page.querySelectorAll(".example figcaption").forEach((c) => c.insertAdjacentHTML("beforeend", COPY));
  [...page.querySelectorAll(".table")].forEach((box, n) => { if (box.closest("agency-demo")) return; box.tabIndex = 0; box.setAttribute("role", "region"); box.ariaLabel = `Table ${n + 1}`; });
  markRead(); drawPaths(); paintButtons(); paintReader();
  page.querySelectorAll('a[href^="http"]').forEach((a) => { a.target = "_blank"; a.rel = "noreferrer"; });
  document.title = id === "welcome" ? COURSE.name : `${PAGES[i].name} · ${COURSE.name}`;
  const before = JSON.parse(sessionStorage.getItem("place") || "null");
  sessionStorage.removeItem("place");
  if (before?.id === id) scrollTo(0, before.y ?? before.far * document.documentElement.scrollHeight - innerHeight);
  else if (y || !jump(section)) scrollTo(0, y);
  if (!first) page.focus({ preventScroll: true });
  page.querySelector(".next .on")?.addEventListener("click", () => saveLessons(readLessons().add(id)));
  arrive(id); paintLine();
}

const drawLibrary = () => { page.innerHTML = `${libraryPage()}<nav class="next" hidden></nav>`; };
page.addEventListener("click", (e) => { if (e.target.closest("[data-backup]")) openSettings("storage"); });

/** How far down a lesson you got. A lesson you only passed through is not remembered. */
let visit = null;
const measure = () => { if (visit) { visit.moved = true; visit.far = Math.max(visit.far, (scrollY + innerHeight) / document.documentElement.scrollHeight); } };
function arrive(id) { visit = id === "welcome" ? null : { id, far: Math.min(1, innerHeight / document.documentElement.scrollHeight), since: Date.now(), moved: false }; }
function leave() { if (visit && (visit.moved || Date.now() - visit.since > 5000)) { recordProgress(visit.id, visit.far * 100); visit.moved = false; } }
addEventListener("scroll", measure, { passive: true });
document.addEventListener("visibilitychange", () => { if (document.hidden) leave(); });

function closeMenu(back) {
  if (!document.body.classList.contains("menu-open")) return;
  document.body.classList.remove("menu-open");
  menuButton.setAttribute("aria-expanded", "false");
  if (back) menuButton.focus();
}
menuButton.onclick = () => {
  if (document.body.classList.contains("menu-open")) return closeMenu();
  document.body.classList.add("menu-open");
  menuButton.setAttribute("aria-expanded", "true");
  menu.querySelector("[aria-current]")?.focus();
};
addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) closeMenu(true); });
addEventListener("click", (e) => { if (e.target === document.querySelector(".frame")) closeMenu(); });
history.scrollRestoration = "manual"; // the page is drawn after the browser would scroll
let resting; // how far down you are goes with the address, for Back and Forward
addEventListener("scroll", () => { clearTimeout(resting); resting = setTimeout(() => history.replaceState({ y: scrollY }, ""), 200); }, { passive: true });
addEventListener("popstate", (e) => { clearTimeout(resting); show({ y: e.state?.y }); });
addEventListener("reader", () => { const bar = page.querySelector(".reader"); if (!bar) return; leaveReader(); bar.nextElementSibling.remove(); bar.outerHTML = readerBar(current, PAGES.find((p) => p.id === current).level > 0); paintButtons(); paintReader(); }); // a feature was switched on or off
addEventListener("address", () => { clearTimeout(resting); show(); });
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]");
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (a.target && a.target !== "_self") || a.getAttribute("href").startsWith("#")) return;
  const at = read(a.href);
  if (at) { e.preventDefault(); go(at.id, at.section); }
});
document.querySelector(".skip").onclick = (e) => { e.preventDefault(); page.focus(); };
addEventListener("progress", () => { drawMenu(); markRead(); drawPaths(); paintButtons(); if (current === "library") drawLibrary(); });
addEventListener("pagehide", () => { leave(); leaveReader(); });
setUpShell({ step(by) { const at = PAGES.findIndex((p) => p.id === current), next = PAGES[at + by]; if (at >= 0 && next) go(next.id); } });

/** Remembers how far down you are, for the next time this page is drawn. */
export const keepPlace = () => sessionStorage.setItem("place", JSON.stringify({ id: current, y: scrollY }));

/** Starts the course. `more` can hold checked(info), draw(page, id) and elements: { "tag-name": Class }. */
export async function start(more = {}) {
  extra = more;
  if (page.dataset.at) { page.querySelectorAll("[data-still]").forEach((e) => e.remove()); ready = { id: page.dataset.at, html: page.innerHTML }; }
  for (const [name, element] of Object.entries({ "quick-check": QuickCheck, "step-diagram": StepDiagram, "live-chart": LiveChart, ...more.elements })) customElements.define(name, element);
  await show({ y: history.state?.y });
  // /raft/?present=module&slide=12&clean=1 opens the slides at once.
  const asked = new URLSearchParams(location.search), at = PAGES.find((p) => p.id === current);
  if (asked.has("present") && at && hasDeck(at)) slides((m) => m.present({ scope: asked.get("present"), id: current, slide: Number(asked.get("slide")) || 1, clean: asked.get("clean") === "1" }));
  if (COURSE.offline && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register(new URL("sw.js", ROOT)).catch(() => {});
}
