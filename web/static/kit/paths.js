// Where to begin and where to go on: Continue, how far you are on each path, and the filters of "Every lesson".
import { PAGES } from "../course.js";
import { read, to } from "./address.js";
import { readLessons, readLibrary } from "./saved.js";
import { esc } from "./text.js";

const page = document.getElementById("page"), info = (id) => PAGES.find((p) => p.id === id);

/** The lesson you stopped in, or the first one you have not done. `far` is how far you got, from 0 to 1. */
export function nextUp() {
  const done = readLessons(), open = readLibrary().history.find((h) => info(h.id)?.level && !done.has(h.id));
  if (open) return { page: info(open.id), far: open.progress / 100 };
  const next = PAGES.some((p) => p.level && done.has(p.id)) && PAGES.find((p) => p.level && !done.has(p.id));
  return next ? { page: next } : null;
}
const goOn = (a, { page: p, far }, text) => { a.href = to(p.id); a.textContent = `${text}: ${p.name}`; if (far) a.dataset.far = far; else delete a.dataset.far; };

export function drawPaths() {
  const done = readLessons(), next = nextUp(), button = document.getElementById("continue");
  if (button && next) goOn(button, next, "Continue");
  page.querySelectorAll(".ways [data-ids]").forEach((card) => {
    const ids = card.dataset.ids.split(" "), n = ids.filter((id) => done.has(id)).length, small = card.querySelector("small");
    small.dataset.size ??= small.textContent; small.textContent = n ? `${n} of ${ids.length} done` : small.dataset.size;
  });
  page.querySelectorAll("ol.path").forEach((list) => {
    const ids = [...list.querySelectorAll("a")].map((a) => read(a.href).id), n = ids.filter((id) => done.has(id)).length, left = ids.find((id) => !done.has(id));
    if (!list.previousElementSibling.matches(".path-now")) list.insertAdjacentHTML("beforebegin", '<p class="path-now"><a class="btn"></a><span></span><span class="bar" aria-hidden="true"><i></i></span></p>');
    const [a, says, bar] = list.previousElementSibling.children;
    a.hidden = !left; if (left) goOn(a, { page: info(left), far: next?.page.id === left ? next.far : 0 }, n ? "Continue" : "Start");
    says.textContent = left ? `${n} of ${ids.length} done` : "You have finished this path."; bar.firstChild.style.width = `${(n / ids.length) * 100}%`;
  });
  filter();
}
// "Continue" also goes back to the place in the lesson.
page.addEventListener("click", (e) => { const a = e.target.closest("[data-far]"); if (a && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) sessionStorage.setItem("place", JSON.stringify({ id: read(a.href).id, far: +a.dataset.far })); });

// --- the filters ---

const LENGTHS = { short: ["Up to 10 minutes", (m) => m <= 10], middle: ["11 to 20 minutes", (m) => m > 10 && m <= 20], long: ["More than 20 minutes", (m) => m > 20] };
const chosen = { module: "", level: "", time: "", show: "" }; // stays until you leave the course, so Back finds the same list
function filter() {
  const lists = [...page.querySelectorAll("ul.map")];
  if (!lists.length) return;
  let form = page.querySelector(".filters");
  if (!form) {
    const select = (name, label, options) => `<label>${label}<select name="${name}">${options.map(([v, text]) => `<option value="${v}" ${chosen[name] === v ? "selected" : ""}>${text}</option>`).join("")}</select></label>`;
    form = document.createElement("form"); form.className = "filters"; form.ariaLabel = "Choose which lessons to show";
    form.innerHTML = select("module", "Module", [["", "All"], ...lists.map((l) => { const name = esc(l.previousElementSibling.previousElementSibling.textContent); return [name, name]; })]) + select("level", "Level", [["", "All"], ["1", "Beginner"], ["2", "Intermediate"], ["3", "Advanced"]]) + select("time", "Length", [["", "All"], ...Object.entries(LENGTHS).map(([k, [text]]) => [k, text])]) + select("show", "Show", [["", "Everything"], ["left", "Not done"], ["done", "Done"], ["saved", "Saved"]]) + '<button class="btn" type="reset">Show all</button><p role="status"></p>';
    form.onsubmit = (e) => e.preventDefault();
    form.onchange = () => { for (const k in chosen) chosen[k] = form.elements[k].value; filter(); };
    form.onreset = (e) => { e.preventDefault(); for (const k in chosen) form.elements[k].value = chosen[k] = ""; filter(); };
    lists[0].previousElementSibling.previousElementSibling.before(form);
  }
  const done = readLessons(), { saved } = readLibrary(), any = Object.values(chosen).some(Boolean);
  let n = 0;
  for (const list of lists) {
    const about = list.previousElementSibling, head = about.previousElementSibling;
    for (const li of list.children) {
      const p = info(read(li.querySelector("a").href).id);
      const fits = (!chosen.module || head.textContent === chosen.module) && (!chosen.level || p.level === +chosen.level) && (!chosen.time || (p.level && LENGTHS[chosen.time][1](p.minutes))) && (!chosen.show || (chosen.show === "saved" ? saved.includes(p.id) : done.has(p.id) === (chosen.show === "done")));
      li.hidden = !fits; n += fits;
    }
    const none = [...list.children].every((li) => li.hidden);
    list.hidden = about.hidden = head.hidden = none;
    const link = page.querySelector(`.contents a[href="#${CSS.escape(head.id)}"]`); if (link) link.hidden = none;
  }
  form.querySelector("[type=reset]").hidden = !any;
  form.querySelector("[role=status]").textContent = n ? `${n} ${n === 1 ? "lesson" : "lessons"}` : "No lesson fits. Change one of the choices.";
}
