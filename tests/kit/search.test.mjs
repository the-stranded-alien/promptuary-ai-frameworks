import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { SITE } from '../../tools/kit/where.mjs'
const { esc, makeIndex, mark, match, near, rank, slug, snippet } = await import(join(SITE, 'kit/text.js'))
const { PAGES } = await import(join(SITE, 'course.js')), { COURSE } = await import(join(SITE, 'config.js'))

const group = { title: 'Basics' }, pages = [{ id: 'a', name: 'Caching', group }, { id: 'b', name: 'Queues', group }]
const index = makeIndex([['a', '', 'Keep a copy close.'], ['a', 'When a cache is full', 'Throw something away.'], ['b', '', 'A queue can sit before a cache. Café.'], ['gone', '', 'cache']], pages)
const found = (q) => rank(index, q).map((e) => `${e.page.id}:${e.heading}`)

test('a heading beats the text, and every word must be there', () => {
  assert.equal(found('cache')[0], 'a:When a cache is full')
  assert.deepEqual(found('queue cache'), ['b:'])
  assert.deepEqual(found('zebra'), [])
})
test('capitals and accents do not matter', () => assert.deepEqual(found('CAFE'), ['b:']))
test('a page that is no longer in the course is left out', () => assert.ok(!index.some((e) => !e.page)))
test('the piece of text shows the word', () => assert.match(snippet({ text: `${'word '.repeat(40)}needle ${'word '.repeat(40)}` }, 'needle'), /needle/))
test('slug and esc', () => { assert.equal(slug('  What’s Raft, really? '), 'what-s-raft-really'); assert.equal(esc('<b a="1">'), '&#60;b a=&#34;1&#34;&#62;') })
test('search.json has every page, and the example word finds something', () => {
  const all = JSON.parse(readFileSync(join(SITE, 'search.json'), 'utf8')), real = makeIndex(all, PAGES)
  assert.deepEqual(PAGES.filter((p) => !all.some(([id]) => id === p.id)).map((p) => p.id), [])
  assert.equal(real.length, all.length)
  assert.ok(!all.some(([, , text]) => /&(#\d+|quot|lt|gt);/.test(text)), 'codes instead of characters')
  assert.ok(rank(real, COURSE.tryWord).length)
})
test('a wrong address leads to lessons with a similar name', () => {
  const list = [{ id: 'hash-tables', name: 'Hash tables' }, { id: 'raft', name: 'Consensus: Raft' }]
  assert.deepEqual(near('/hash-table.html', list).map((p) => p.id), ['hash-tables']); assert.deepEqual(near('/en/consensus/', list).map((p) => p.id), ['raft']); assert.deepEqual(near('/', list), [])
})

test('found words are marked, and the text stays safe', () => {
  assert.equal(mark('Cache <b> Café', 'cafe cache'), '<mark>Cache</mark> &#60;b&#62; <mark>Café</mark>'); assert.equal(mark('a+b', 'a+b'), '<mark>a+b</mark>'); assert.equal(mark('Raft', ''), 'Raft')
})
test('actions are found by name first, then by other words', () => {
  const things = [{ name: 'Storage settings', also: 'backup restore' }, { name: 'Back up, restore or delete' }]
  assert.deepEqual(match(things, 'restore').map((t) => [t.name[0], t.exact]), [['B', true], ['S', false]]); assert.equal(match(things, 'stor')[0].exact, false); assert.equal(match(things, 'storage')[0].exact, true); assert.deepEqual(match(things, 'b'), []); assert.deepEqual(match(things, 'age'), [])
})
