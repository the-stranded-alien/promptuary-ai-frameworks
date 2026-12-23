// <practice-quiz>: questions from all lessons, mixed. <flash-cards>: the glossary, one word at a time.
import { GROUPS, PAGES } from "../course.js";
import { readLessons } from "./saved.js";
import { ROOT, to } from "./address.js";

const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const load = (name) => fetch(new URL(name, ROOT)).then((r) => { if (!r.ok) throw new Error(); return r.json(); });
const SORRY = "<p>The questions couldn’t be loaded. Check your connection, then reload.</p>";

export class PracticeQuiz extends HTMLElement {
  async connectedCallback() {
    if (this.all) return;
    try { this.all = await load("questions.json"); } catch { this.innerHTML = SORRY; return; }
    const group = new Map(PAGES.map((p) => [p.id, p.group.id]));
    this.all = this.all.map((q) => ({ ...q, group: group.get(q.lesson) }));
    this.start();
  }
  start() {
    const read = readLessons(), mine = this.all.filter((q) => read.has(q.lesson)).length, groups = GROUPS.filter((g) => this.all.some((q) => q.group === g.id));
    this.innerHTML = `<form class="quiz-start"><label for="quiz-from">Questions from</label><select id="quiz-from"><option value="">All modules (${this.all.length})</option>${mine ? `<option value="read">Lessons I have done (${mine})</option>` : ""}${groups.map((g) => `<option value="${g.id}">${g.title} (${this.all.filter((q) => q.group === g.id).length})</option>`).join("")}</select>
      <label for="quiz-size">How many</label><select id="quiz-size"><option>10</option><option>20</option><option>40</option></select><button class="btn main">Start</button></form>`;
    this.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const from = this.querySelector("#quiz-from").value, done = readLessons();
      this.set = shuffle(this.all.filter((q) => (!from ? true : from === "read" ? done.has(q.lesson) : q.group === from))).slice(0, +this.querySelector("#quiz-size").value);
      this.right = 0; this.missed = []; this.ask(0);
    };
  }
  ask(i) {
    const q = this.set[i];
    if (!q) return this.finish();
    const order = shuffle(q.a.map((_, n) => n)), page = PAGES.find((p) => p.id === q.lesson);
    this.innerHTML = `<p class="quiz-count">Question ${i + 1} of ${this.set.length}. ${this.right} right so far.</p><p class="quiz-question" tabindex="-1">${q.q}</p>${order.map((n) => `<button class="answer-button" data-n="${n}">${q.a[n]}</button>`).join("")}<div class="why" role="status"></div>`;
    this.querySelector(".quiz-question").focus({ preventScroll: true });
    this.onclick = (e) => {
      const button = e.target.closest(".answer-button");
      if (!button) return;
      const ok = +button.dataset.n === q.right;
      this.right += ok; if (!ok) this.missed.push(q);
      this.querySelectorAll(".answer-button").forEach((b) => { b.disabled = true; if (+b.dataset.n === q.right) b.classList.add("right"); else if (b === button) b.classList.add("wrong"); });
      this.querySelector(".why").innerHTML = `<p>${ok ? "Yes." : "Not quite."} ${q.why}</p><p><a href="${to(q.lesson)}">Lesson: ${page.name}</a></p><button class="btn main next-question">${i + 1 < this.set.length ? "Next question" : "See the result"}</button>`;
      const next = this.querySelector(".next-question"); next.onclick = (x) => { x.stopPropagation(); this.ask(i + 1); }; next.focus({ preventScroll: true });
    };
  }
  finish() {
    this.onclick = null;
    const lessons = [...new Set(this.missed.map((q) => q.lesson))].map((id) => PAGES.find((p) => p.id === id));
    this.innerHTML = `<p class="quiz-question" tabindex="-1">${this.right} of ${this.set.length} right.</p>${lessons.length ? `<p>Worth another look:</p><ul>${lessons.map((p) => `<li><a href="${to(p.id)}">${p.name}</a></li>`).join("")}</ul>` : "<p>Nothing to repeat. Try another module.</p>"}<button class="btn main">Practise again</button>`;
    this.querySelector(".quiz-question").focus({ preventScroll: true });
    this.querySelector("button").onclick = () => this.start();
  }
}

export class FlashCards extends HTMLElement {
  async connectedCallback() {
    if (this.words) return;
    try { this.words = shuffle(await load("words.json")); } catch { this.innerHTML = SORRY; return; }
    this.innerHTML = `<p class="quiz-count" role="status"></p><p class="card-word"></p><div class="card-what" role="status"></div><p class="card-buttons"><button class="btn main turn">Show the meaning</button><button class="btn again">Not yet</button><button class="btn known">I knew it</button></p>`;
    this.known = 0; this.total = this.words.length;
    this.querySelector(".turn").onclick = () => { this.querySelector(".card-what").innerHTML = this.words[0][1]; this.querySelector(".turn").hidden = true; this.querySelectorAll(".again,.known").forEach((b) => (b.hidden = false)); this.querySelector(".known").focus({ preventScroll: true }); };
    this.querySelector(".again").onclick = () => { this.words.splice(Math.min(6, this.words.length - 1), 0, this.words.shift()); this.draw(true); };
    this.querySelector(".known").onclick = () => { this.words.shift(); this.known++; this.draw(true); };
    this.draw();
  }
  draw(focus) {
    const word = this.words[0], turn = this.querySelector(".turn");
    this.querySelector(".quiz-count").textContent = `${this.known} of ${this.total} known`;
    this.querySelector(".card-word").textContent = word ? word[0] : "That was every word.";
    this.querySelector(".card-what").textContent = "";
    this.querySelectorAll(".again,.known").forEach((b) => (b.hidden = true));
    turn.hidden = !word;
    if (focus && word) turn.focus({ preventScroll: true });
  }
}
