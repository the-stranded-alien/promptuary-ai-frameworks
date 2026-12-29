// The @slides block: every rule that stops a build, and that nothing of it reaches the lesson, the search or the questions.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, test } from 'node:test'
import { isFile, lostFiles } from '../../tools/kit/pages.mjs'
import { countWords, deckOf, MOST, readSlides, takeSlides } from '../../tools/kit/slides.mjs'
import { SITE } from '../../tools/kit/where.mjs'

let store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, removeItem: (k) => store.delete(k), setItem: (k, v) => store.set(k, String(v)) }
globalThis.dispatchEvent = () => {}
const { COURSE, KEYS } = await import(join(SITE, 'config.js')), { PAGES } = await import(join(SITE, 'course.js')), saved = await import(join(SITE, 'kit/saved.js'))
beforeEach(() => { store = new Map() })

const make = {
  line: (t) => t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'), plain: (h) => h.replace(/<[^>]+>/g, ''), blocks: (t) => `[${t}]`, code: (lang, t) => `<pre class="code">${t}</pre>`,
  question: (q, answers, why) => `<div class="ask">${q}${answers.map((a) => (a.right ? `+${a.html}` : `-${a.html}`)).join('')}${why}</div>`, scenes: { gate: {}, map: {} }, charts: { curve: {} },
}
/** Reads one or more slides and gives them with everything that is wrong. */
const read = (text) => { const wrong = [], slides = readSlides({ lines: text.split('\n') }, make, (w) => wrong.push(w)); return { slides, wrong } }
const take = (text) => { const wrong = []; return { ...takeSlides(text, (w) => wrong.push(w)), wrong } }
const stops = (text, why) => { const { wrong } = read(text); assert.ok(wrong.some((w) => why.test(w)), `${text}\nshould stop with ${why}, but: ${wrong.join('; ') || 'nothing'}`) }
const fine = (text) => { const { slides, wrong } = read(text); assert.deepEqual(wrong, []); return slides }

test('the block is taken out of the lesson before anything else reads it', () => {
  const { body, block, wrong } = take('Text.\n\n?? In the lesson\n\n@slides 8\n--- One\n@diagram gate | A\n?? Not in the lesson\n@end\n')
  assert.deepEqual(wrong, []); assert.equal(body, 'Text.\n\n?? In the lesson'); assert.equal(block.minutes, 8); assert.equal(block.lines.length, 3)
})
test('a lesson about slides can show the block as code', () => { const text = 'See:\n\n```\n@slides 8\n--- One\n@end\n```'; assert.deepEqual(take(text), { body: text, block: null, wrong: [] }) })
test('a block that is not complete stops the build', () => {
  for (const [text, why] of [['@slides\n--- A\n@end', /planned minutes/], ['@slides ten\n--- A\n@end', /planned minutes/], ['@slides 8\n--- A', /no @end/], ['@slides 8\n--- A\n@end\nMore', /last thing/], ['@slides 8\n@end\n@slides 9\n@end', /two @slides/], ['Text\n@end', /without @slides/]]) assert.ok(take(text).wrong.some((w) => why.test(w)), text)
})
test('titles, points, words and rows have a limit', () => {
  const words = (n) => Array(n).fill('word').join(' '), points = (n) => Array(n).fill('- a').join('\n'), rows = (n) => ['| a | b |', '|---|---|', ...Array(n).fill('| 1 | 2 |')].join('\n')
  fine(`--- ${'t'.repeat(MOST.title)}\n${points(MOST.points)}`); stops(`--- ${'t'.repeat(MOST.title + 1)}`, /61 characters/); stops(`--- A\n${points(MOST.points + 1)}`, /6 points/)
  fine(`--- A\n- ${words(MOST.words)}`); stops(`--- A\n- ${words(MOST.words + 1)}`, /15 words/); stops(`--- A\n- ${words(8)}\n  ${words(8)}`, /16 words/)
  fine(`--- A\n${rows(MOST.rows)}`); stops(`--- A\n${rows(MOST.rows + 1)}`, /7 rows/)
  assert.equal(countWords('Use $x^2 + y$ and [this page](https://a.b/c d) – now'), 6)
})
test('a slide holds one drawing or chart, and it must exist', () => {
  stops('--- A\n@diagram gate | A\n@chart curve | B', /two drawings or charts/); stops('--- A\n@diagram nothing | A', /no drawing called nothing/); stops('--- A\n@chart gate | A', /no chart called gate/)
})
test('a question needs one right answer, a reason, and a slide of its own', () => {
  fine('--- A\n?? Which?\n- one\n+ two\n>> Because.')
  stops('--- A\n?? Which?\n- one\n- two\n>> Because.', /one right answer/); stops('--- A\n?? Which?\n- one\n+ two', /says why/); stops('--- A\nText.\n\n?? Which?\n- one\n+ two\n>> Because.', /slide of its own/)
})
test('only demo has a name, and only a demo has a result', () => { stops('--- A | wide', /only “\| demo”/); stops('--- A\n=> It works', /Write “\| demo”/); stops('--- A | demo\n1. Go\n@diagram gate | A', /demo cannot hold/) })
test('what cannot be read is never shown to a reader', () => { for (const l of ['@picture x', '## Heading', '>> Why']) stops(`--- A\n${l}`, /cannot read/); stops('Text first', /must be a title/); stops('---\n- a', /no title/); stops('--- A\n```python run\nx\n```', /Leave out “run”/) })
test('the layout follows from what is on the slide', () => {
  const kind = (text) => fine(`--- A\n${text}`)[0].layout
  for (const [text, layout] of [['', 'title'], ['- a', 'points'], ['1. a', 'points'], ['Words.', 'text'], ['| a |\n|---|\n| b |', 'table'], ['```js\nx\n```', 'code'], ['!!! This', 'remember'], ['@diagram gate | A', 'drawing'], ['@chart curve | A', 'chart'], ['- a\n@diagram gate | A', 'beside'], ['?? Q\n+ a\n- b\n>> c', 'question']]) assert.equal(kind(text), layout, text)
  const [demo] = fine('--- Decline | demo\n1. Press\n=> Nothing is sent'); assert.equal(demo.layout, 'demo'); assert.equal(demo.title, 'Decline'); assert.match(demo.html, /class="expect"><p>Nothing is sent/)
})
test('notes go on until the next slide, and code may hold any line', () => {
  const [a, b] = fine('--- A\n- a\n??? First\nSecond **line**\n\n- not a point\n--- B\n```\n--- no slide\n??? no note\n```')
  assert.equal(a.notes, 'First\nSecond line\n\n- not a point'); assert.ok(!a.html.includes('First')); assert.equal(b.notes, ''); assert.match(b.html, /--- no slide\n\?\?\? no note/)
})
test('a deck gets a first and a last slide when it has none', () => {
  const deck = (text) => deckOf({ minutes: 8, lines: text.split('\n') }, { name: 'The lesson', closing: 'One thing' }, make, assert.fail).slides.map((s) => `${s.layout}: ${s.title}`)
  assert.deepEqual(deck('--- A\n- a'), ['title: The lesson', 'points: A', 'remember: Remember']); assert.deepEqual(deck('--- Mine\n--- A\n- a\n--- End\n!!! b'), ['title: Mine', 'points: A', 'remember: End'])
})

test('nothing of a deck is in its lesson, the search or the questions', () => {
  const folder = join(SITE, 'slides'), files = existsSync(folder) ? readdirSync(folder) : [], text = (f) => readFileSync(join(SITE, f), 'utf8')
  assert.deepEqual(files.sort(), PAGES.filter((p) => p.slides).map((p) => `${p.id}.json`).sort(), 'course.js and slides/ do not agree')
  for (const p of PAGES.filter((x) => x.slides)) {
    const deck = JSON.parse(text(`slides/${p.id}.json`)); assert.equal(deck.minutes, p.slides)
    const notes = deck.slides.flatMap((s) => s.notes.split('\n')).filter((l) => l.length > 60); assert.ok(notes.length)
    for (const f of [`chapters/${p.id}.html`, `${p.id}/index.html`, 'search.json', 'questions.json']) { const all = text(f); for (const l of notes) assert.ok(!all.includes(l) && !all.includes(JSON.stringify(l).slice(1, -1)), `${f} has “${l}”`); assert.ok(!/@slides|@end|^---|\?\?\?/m.test(all), f) }
  }
})

test('a file of a lesson must be in site/files', () => {
  for (const f of ['files/plan.xlsx', 'files/agents/plan-2.pdf']) assert.ok(isFile(f), f)
  for (const f of ['files/', 'files/../config.js', '/files/a.pdf', 'other/a.pdf', 'files/a b.pdf', 'files/.hidden']) assert.ok(!isFile(f), f)
  const html = '<a href="files/here.pdf">A</a> <a href="files/gone.pdf">B</a> <a href="https://a.b/files/x">C</a>', lost = lostFiles('raft', html, (f) => f === 'files/here.pdf')
  assert.equal(lost.length, 1); assert.match(lost[0], /raft.*files\/gone\.pdf/)
})

test('the settings for slides are safe, in a backup, and can be reset', () => {
  const normal = { theme: 'light', notes: false, steps: false, plain: false }, mine = { theme: 'sepia', notes: true, steps: true, plain: true }
  assert.deepEqual(saved.readSlides(), normal); store.set(KEYS.slides, '{"theme":"pink","notes":"yes"'); assert.deepEqual(saved.readSlides(), normal); store.set(KEYS.slides, '{"theme":"pink","notes":1}'); assert.deepEqual(saved.readSlides(), normal)
  store.set(KEYS.slides, JSON.stringify(mine)); assert.deepEqual(saved.readSlides(), mine)
  const file = saved.makeBackup(); store.clear(); assert.deepEqual(JSON.parse(saved.openBackup(file).settings[KEYS.slides]), mine); assert.ok(saved.SETTING_KEYS.includes(KEYS.slides))
})
test('PowerPoint is not part of the first offline download', { skip: !COURSE.offline }, () => { const sw = readFileSync(join(SITE, 'sw.js'), 'utf8'); assert.ok(existsSync(join(SITE, 'vendor/pptx.js'))); assert.ok(!sw.includes('vendor/pptx.js')) })
