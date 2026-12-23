// Progress is the one thing a reader can lose. These tests use what earlier versions really stored.
// The names are written out here on purpose: if a name changes, people's progress is gone, and a test must say so.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, test } from 'node:test'
import { ROOT, SITE, tool } from '../../tools/kit/where.mjs'

let store, full
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null, removeItem: (k) => store.delete(k),
  setItem(k, v) { if (full) throw new DOMException('full', 'QuotaExceededError'); store.set(k, String(v)) },
}
let heard = []
globalThis.dispatchEvent = (e) => heard.push(e.type)
const { APP_VERSION, COURSE, KEYS, RELEASES } = await import(join(SITE, 'config.js'))
const saved = await import(join(SITE, 'kit/saved.js'))
beforeEach(() => { store = new Map(); full = false; heard = [] })
const old = JSON.parse(readFileSync(join(ROOT, 'tests/saved-data.json'), 'utf8')) // how a browser and a backup looked in an earlier version

test('the names in the browser are the ones people already have', () => { for (const [k, name] of Object.entries(old.keys)) assert.equal(KEYS[k], name) })
test('progress and settings of an earlier version are read', () => {
  for (const [k, v] of Object.entries(old.browser)) store.set(k, v)
  assert.deepEqual([...saved.readLessons()], old.lessons)
  for (const [k, v] of Object.entries(old.reading)) assert.equal(saved.readReading()[k], v)
  assert.equal(saved.get(KEYS.theme), 'dark')
})
test('a backup of an earlier version opens', () => assert.deepEqual(saved.openBackup(JSON.stringify(old.backup)).lessons, old.lessons))
test('back up, empty, restore gives the same lessons', () => {
  saved.saveLessons(new Set(old.lessons))
  const file = saved.makeBackup()
  store.clear()
  assert.equal(saved.readLessons().size, 0)
  saved.saveLessons(new Set(saved.openBackup(file).lessons))
  assert.deepEqual([...saved.readLessons()], old.lessons)
})
test('every lesson of the course survives a backup', async () => {
  const { PAGES } = await import(join(SITE, 'course.js')), ids = PAGES.map((p) => p.id)
  saved.saveLessons(new Set(ids))
  assert.deepEqual(saved.openBackup(saved.makeBackup()).lessons, ids)
})
test('other files are refused in words', () => {
  for (const [text, says] of [['nonsense', /isn’t a backup/], ['null', /isn’t a backup from/], ['{"app":"promptuary-notes"}', /isn’t a backup from/], [JSON.stringify({ app: COURSE.app, version: 3, lessons: [] }), /newer version/], [JSON.stringify({ app: COURSE.app, version: 1 }), /damaged/]]) assert.throws(() => saved.openBackup(text), says)
  assert.deepEqual(saved.openBackup(JSON.stringify({ app: COURSE.app, version: 1, lessons: ['raft', 5, '<b>', null] })).lessons, ['raft'])
})

test('a damaged list is put aside before anything is saved', () => {
  for (const broken of ['["a","b', '{"a":1}', '7', 'null']) {
    store.clear(); store.set(KEYS.read, broken)
    assert.equal(saved.readLessons().size, 0)
    assert.equal(saved.isDamaged(), true)
    assert.equal(saved.unreadable(), broken)
    assert.equal(saved.saveLessons(new Set(['one'])), true)
    assert.equal(store.get(`${KEYS.read}-unreadable`), broken)
    assert.deepEqual([...saved.readLessons()], ['one'])
    assert.equal(saved.unreadable(), broken)
    assert.equal(saved.isDamaged(), false)
  }
})
test('a second damaged list does not replace the first', () => {
  for (const broken of ['["first', '["second']) { store.set(KEYS.read, broken); saved.saveLessons(new Set(['x'])) }
  assert.equal(saved.unreadable(), '["first\n["second')
})
test('nothing saved, an empty text and a good list are not damage', () => {
  for (const fine of [null, '', '[]', '["a"]']) { store.clear(); if (fine !== null) store.set(KEYS.read, fine); assert.equal(saved.isDamaged(), false); assert.equal(saved.unreadable(), null) }
})
test('when the browser refuses, progress stays until the page closes, and the reader is told', () => {
  store.set(KEYS.read, '["a"]'); full = true
  assert.equal(saved.saveLessons(new Set(['a', 'b'])), false)
  assert.deepEqual([...saved.readLessons()], ['a', 'b'])
  assert.ok(heard.includes('not-saved'))
  assert.equal(JSON.parse(saved.makeBackup()).lessons.length, 2)
  full = false
  assert.equal(saved.saveLessons(new Set(['a', 'b', 'c'])), true)
  assert.equal(store.get(KEYS.read), '["a","b","c"]')
})
test('a damaged list that cannot be put aside is not written over', () => {
  store.set(KEYS.read, '["broken'); full = true
  assert.equal(saved.saveLessons(new Set(['b'])), false)
  assert.equal(store.get(KEYS.read), '["broken')
  full = false; saved.saveLessons(new Set()) // for the next test
})
test('damaged settings fall back to the normal ones', () => {
  const normal = saved.readReading()
  for (const broken of ['{"text"', 'null', '7', '{"text":"comic","size":3}']) { store.set(KEYS.reading, broken); assert.deepEqual(saved.readReading(), normal) }
})

test('a damaged choice of voice falls back too, and a backup holds every setting', () => {
  for (const broken of ['{"voice"', 'null', '7', '{"voice":5,"rate":99}']) { store.set(KEYS.speech, broken); assert.deepEqual(saved.readSpeech(), { voice: '', rate: 1 }) }
  store.set(KEYS.speech, '{"voice":"x","rate":1.25}'); store.set(KEYS.motion, 'less')
  const { settings } = JSON.parse(saved.makeBackup())
  assert.deepEqual([settings.speech, settings.motion, settings.reading.width], [{ voice: 'x', rate: 1.25 }, 'less', 'normal'])
})

// The library: saved lessons and history. Its names and its shape are written out, as above.
const LIBRARY = `${KEYS.theme.replace(/-theme$/, '')}-library`
test('the library is kept under one name, and one bad item does not hide the others', () => {
  assert.equal(KEYS.library, LIBRARY)
  store.set(LIBRARY, JSON.stringify({ saved: ['raft', 5, 'raft', '<b>'], history: [{ id: 'a', progress: 140, at: 5 }, null, { id: 7 }, { id: 'b' }] }))
  assert.deepEqual(saved.readLibrary(), { saved: ['raft'], history: [{ id: 'a', progress: 100, at: 5 }, { id: 'b', progress: 0, at: 0 }] })
})
test('a damaged library is put aside, and the lessons that are done are not touched', () => {
  store.set(KEYS.read, '["a"]'); store.set(LIBRARY, '{"saved":["x"')
  assert.equal(saved.isDamaged(), true)
  saved.saveLibrary({ saved: ['y'], history: [] })
  assert.equal(store.get(`${LIBRARY}-unreadable`), '{"saved":["x"'); assert.equal(saved.unreadable(), '{"saved":["x"'); assert.equal(saved.isDamaged(), false)
  assert.equal(store.get(KEYS.read), '["a"]')
})
test('history keeps the furthest point, the newest first, and nothing when it is turned off', () => {
  saved.recordProgress('a', 60); saved.recordProgress('b', 10); saved.recordProgress('a', 20)
  assert.deepEqual(saved.readLibrary().history.map((h) => [h.id, h.progress]), [['a', 60], ['b', 10]])
  store.set(KEYS.remember, 'off'); saved.recordProgress('c', 50); assert.equal(saved.readLibrary().history.length, 2)
  store.delete(KEYS.remember); for (let i = 0; i < 300; i++) saved.recordProgress(`l${i}`, 1); assert.equal(saved.readLibrary().history.length, 200)
})
test('back up, empty, restore gives everything back, settings too', () => {
  saved.saveLessons(new Set(['a', 'b'])); saved.saveLibrary({ saved: ['b', 'c'], history: [{ id: 'c', progress: 40, at: 9 }] })
  store.set(KEYS.theme, 'sepia'); store.set(KEYS.look, 'bold'); store.set(KEYS.reading, JSON.stringify({ ...saved.readReading(), width: 'wide' }))
  const everything = [[...saved.readLessons()], saved.readLibrary(), saved.readReading()], file = saved.makeBackup()
  store.clear()
  const backup = saved.openBackup(file), { lessons, saved: kept, history } = saved.addBackup(backup)
  assert.deepEqual([lessons, kept, history], [2, 2, 1])
  for (const [k, v] of Object.entries(backup.settings)) if (v !== null) store.set(k, v)
  assert.deepEqual([[...saved.readLessons()], saved.readLibrary(), saved.readReading()], everything)
  assert.equal(store.get(KEYS.theme), 'sepia'); assert.equal(store.get(KEYS.look), 'bold')
})
test('a backup adds and never removes, and Undo takes back only what it added', () => {
  saved.saveLessons(new Set(['mine'])); saved.saveLibrary({ saved: ['mine'], history: [{ id: 'mine', progress: 80, at: 5 }] })
  const { undo } = saved.addBackup(saved.openBackup(JSON.stringify({ app: COURSE.app, version: 2, lessons: ['theirs', 'mine'], library: { saved: ['theirs'], history: [{ id: 'mine', progress: 30, at: 7 }, { id: 'theirs', progress: 10, at: 1 }] } })))
  assert.deepEqual([...saved.readLessons()], ['mine', 'theirs'])
  assert.deepEqual(saved.readLibrary(), { saved: ['mine', 'theirs'], history: [{ id: 'mine', progress: 80, at: 7 }, { id: 'theirs', progress: 10, at: 1 }] })
  saved.saveLessons(saved.readLessons().add('later')); undo()
  assert.deepEqual([...saved.readLessons()], ['mine', 'later'])
  assert.deepEqual(saved.readLibrary(), { saved: ['mine'], history: [{ id: 'mine', progress: 80, at: 5 }] })
})
test('a backup cannot bring in a setting that does not exist, or an address to connect to', () => {
  const { settings } = saved.openBackup(JSON.stringify({ app: COURSE.app, version: 1, lessons: [], settings: { theme: 'neon', look: 'bold', contrast: 5, backend: 'http://bad.example', reading: 'x' } }))
  assert.equal(settings[KEYS.theme], null); assert.equal(settings[KEYS.look], 'bold'); assert.equal(settings[KEYS.contrast], null)
  assert.ok(!JSON.stringify(settings).includes('bad.example'))
})

test('versions: the same number everywhere, newest first, at most four notes', () => {
  assert.equal(RELEASES[0].version, APP_VERSION)
  assert.ok(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version.startsWith(APP_VERSION))
  const number = (v) => v.split('.').reduce((n, x, i) => n + x * 1000 ** (2 - i), 0)
  RELEASES.forEach((r, i) => { assert.ok(r.notes.length >= 1 && r.notes.length <= 4, r.version); if (i) assert.ok(number(RELEASES[i - 1].version) > number(r.version), r.version) })
})
test('the page uses the same names before the first paint', () => {
  const html = readFileSync(join(SITE, 'index.html'), 'utf8')
  for (const k of ['look', 'theme', 'contrast', 'reading']) assert.ok(html.includes(`'${KEYS[k]}'`), KEYS[k])
  assert.ok(html.includes(`<title>${COURSE.name}</title>`)); assert.ok(COURSE.app.endsWith(tool.id))
})

test('words and questions come back after 1, 3, 7, 16 and 35 days', () => {
  const day = 864e5, start = new Date(2026, 0, 5, 21).getTime(), midnight = (t) => new Date(t).setHours(0, 0, 0, 0)
  let card = saved.answered(undefined, 'w:raft', true, start), now = start; const waits = []
  while (card.due) { waits.push(Math.round((card.due - midnight(now)) / day)); assert.equal(saved.answered(card, card.id, true, card.due - 1), card); now = card.due + 5; assert.ok(saved.isDue(card, now)); card = saved.answered(card, card.id, true, now) }
  assert.deepEqual(waits, [1, 3, 7, 16, 35]); assert.equal(saved.isDue(card, now * 2), false)
  assert.deepEqual([saved.answered(card, card.id, false, start).step, saved.answered(card, card.id, false, start).due], [0, midnight(start) + day])
})
test('practice is kept, backed up, added and undone', () => {
  saved.answer('q:raft:abc', true, true); assert.deepEqual(saved.readCards(), []); saved.answer('q:raft:abc', false, true); saved.answer('w:raft', true); assert.equal(saved.readCards().length, 2)
  const backup = saved.openBackup(saved.makeBackup()); assert.equal(backup.cards.length, 2)
  store.clear(); saved.saveCards([{ id: 'w:raft', step: 3, due: 5, at: Date.now() + 1e6 }]); const { undo } = saved.addBackup(backup)
  assert.deepEqual(saved.readCards().map((c) => [c.id, c.step]), [['w:raft', 3], ['q:raft:abc', 0]]); undo(); assert.deepEqual(saved.readCards().map((c) => c.id), ['w:raft'])
  store.set(KEYS.cards, '[{"id":"w:ok"},{"id":"<b>"},7]'); assert.deepEqual(saved.readCards().map((c) => c.id), ['w:ok'])
  store.set(KEYS.cards, '[{"id'); saved.answer('w:new', true); assert.equal(store.get(`${KEYS.cards}-unreadable`), '[{"id'); assert.equal(saved.readCards().length, 1)
})
test('every word and question has its own name', async () => {
  const { cardOf, questionOf } = await import(join(SITE, 'kit/text.js')), read = (f) => JSON.parse(readFileSync(join(SITE, f), 'utf8'))
  for (const ids of [read('words.json').map(cardOf), read('questions.json').map(questionOf)]) { assert.equal(new Set(ids).size, ids.length); for (const id of ids) assert.match(id, /^[wq]:[a-z0-9:-]{1,120}$/) }
})
