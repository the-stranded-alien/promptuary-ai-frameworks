// Your library: where you stopped, what you saved and what you have done.
import { icon } from "../icons.js";
import { ROOT, to } from "./address.js";
import { GROUPS, PAGES } from "../course.js";
import { isDue, readCards, readLessons, readLibrary, saveLessons, saveLibrary } from "./saved.js";
import { toast } from "./shell.js";

const page = document.getElementById("page");
const info = (id) => PAGES.find((p) => p.id === id);
const when = (at) => { const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5); return days < 1 ? "today" : days === 1 ? "yesterday" : new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long" }); };

// --- on a lesson: Save, and Mark as done ---

const paint = { save(button, on) { button.setAttribute("aria-pressed", on); button.innerHTML = `${icon("Bookmark", 16)}<b>${on ? "Saved" : "Save"}</b>`; } };
export const saveButton = (id) => `<button class="tool save" data-id="${id}"></button>`;
export const doneRow = (id) => `<p class="done-row" data-id="${id}"></p>`;
/** Shows what is saved and done, after it changed here or in another tab. */
export function paintButtons() {
  const { saved } = readLibrary(), done = readLessons();
  page.querySelectorAll(".save").forEach((b) => paint.save(b, saved.includes(b.dataset.id)));
  page.querySelectorAll(".done-row").forEach((row) => { const on = done.has(row.dataset.id); row.innerHTML = `${on ? `<span>${icon("Check", 16)}You have done this lesson.</span>` : ""}<button class="btn" data-done>${on ? "Mark as not done" : `${icon("Check", 16)}Mark as done`}</button>`; });
}
function toggleSaved(id) {
  const library = readLibrary(), at = library.saved.indexOf(id);
  saveLibrary({ ...library, saved: at < 0 ? [id, ...library.saved] : library.saved.filter((x) => x !== id) });
  if (at < 0) fetch(new URL(`chapters/${id}.html`, ROOT)).catch(() => {}); // keeps it for reading without a connection
  if (at >= 0) toast("Removed from your saved lessons.", { label: "Undo", run() { const now = readLibrary(); if (!now.saved.includes(id)) saveLibrary({ ...now, saved: now.saved.toSpliced(at, 0, id) }); } });
}
page.addEventListener("click", (e) => {
  const button = e.target.closest(".save, [data-done], [data-unsave]");
  if (!button) return;
  if (!("done" in button.dataset)) {
    toggleSaved(button.dataset.id ?? button.dataset.unsave);
    if ("unsave" in button.dataset) page.focus({ preventScroll: true }); // the button is gone
    return;
  }
  const lessons = readLessons(), { id } = button.parentElement.dataset;
  if (!lessons.delete(id)) lessons.add(id);
  saveLessons(lessons); page.querySelector("[data-done]")?.focus();
});

// --- the page ---

const empty = (text) => `<p class="empty">${text}</p>`;
const item = (id, note, more = "", far) => `<li><a href="${to(id)}" ${far ? `data-far="${far}"` : ""}>${info(id).name}</a>${note ? `<small>${note}</small>` : ""}${more}</li>`;

export const opened = (h) => `${h.progress}% read, ${when(h.at)}`;

/** What practice wants back today. */
function repeat() {
  const due = readCards().filter((c) => isDue(c)), of = (kind) => due.filter((c) => c.id.startsWith(kind)).length, words = of("w:"), questions = of("q:");
  if (!due.length || !info("practice")) return "";
  return `<h2>To repeat today</h2><ul class="shelf">${questions ? item("practice", `${questions} ${questions === 1 ? "question" : "questions"} you missed`) : ""}${words ? item("flashcards", `${words} ${words === 1 ? "word" : "words"}`) : ""}</ul>`;
}
export function libraryPage() {
  const { saved, history } = readLibrary(), done = readLessons(), known = (id) => info(id);
  const open = history.filter((h) => known(h.id) && !done.has(h.id)).slice(0, 6), kept = saved.filter(known), finished = [...done].filter(known);
  return `<h1>Your library</h1><p class="lead">Where you stopped, what you saved and what you have done. It is kept in this browser only.</p>
  ${repeat()}<h2>Continue</h2>${open.length ? `<ul class="shelf">${open.map((h) => item(h.id, opened(h), `<span class="bar" aria-hidden="true"><i style="width:${h.progress}%"></i></span>`, h.progress / 100)).join("")}</ul>` : empty("Lessons you have opened but not finished appear here.")}
  <h2>Saved</h2>${kept.length ? `<ul class="shelf">${kept.map((id) => item(id, `${info(id).group.title}${done.has(id) ? ", done" : ""}`, `<button class="pr-icon-btn" data-unsave="${id}" aria-label="Remove ${info(id).name}" data-tooltip="Remove">${icon("X", 16)}</button>`)).join("")}</ul>` : empty("Press Save at the top of a lesson to keep it here.")}
  <h2>Done</h2>${finished.length ? `<p>${finished.length} of ${PAGES.length} lessons.</p>${GROUPS.map((group) => [group, group.items.filter((p) => done.has(p.id))]).filter(([, items]) => items.length).map(([group, items]) => `<h3>${group.title} <small>${items.length} of ${group.items.length}</small></h3><ul class="shelf small">${items.map((p) => item(p.id)).join("")}</ul>`).join("")}` : empty("A lesson is done when you press Next at its end, or Mark as done.")}
  <div class="actions"><button class="btn" data-backup>${icon("Download", 16)}Back up or restore</button></div>`;
}
