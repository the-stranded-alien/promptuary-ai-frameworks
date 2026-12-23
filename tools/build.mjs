#!/usr/bin/env node
// Turns the lessons in web/static/chapters into pages with their own address, and writes the search, the sitemap and the offline worker.
//   node tools/build.mjs [--check]      --check changes nothing and fails if something is old
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { deadLinks, deeper, lists, readPaths } from './kit/lists.mjs'
import { addPages, write } from './kit/pages.mjs'
import { searchIndex } from './kit/search-index.mjs'
import { SITE } from './kit/where.mjs'

const { CHECKED, GROUPS, PAGES } = await import(join(SITE, 'course.js')), { SCENES } = await import(join(SITE, 'scenes.js'))
const files = new Map(), html = (id) => files.get(`chapters/${id}.html`) ?? readFileSync(join(SITE, 'chapters', `${id}.html`), 'utf8'), snippets = JSON.parse(readFileSync(join(SITE, 'data/snippets.json'), 'utf8'))
const esc = (v) => v.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
// Without JavaScript, an example is its code and what it printed.
const extra = (page) => page.replace(/<try-code name="([^"]+)"([^>]*)><\/try-code>/g, (_, name, more) => `<try-code name="${name}"${more}><noscript><pre>${esc(snippets[name].source.trim())}</pre>${snippets[name].output ? `<p>Output</p><pre>${esc(snippets[name].output)}</pre>` : ''}</noscript></try-code>`)

const ABOUT = {
  'Start here': '', Foundations: 'What an agent is, the four frameworks in plain words, and your computer made ready.',
  'Pydantic AI': 'An agent in typed Python, from the first line to production.', 'Build a harness': 'Give an agent files, commands, helpers, memory and rules.',
  LangChain: 'An agent with ready-made rules around it, and many integrations.', LangGraph: 'A process drawn as a graph, saved after every step.',
  Temporal: 'Ordinary code that continues after a crash, even weeks later.', 'Compare and choose': 'The same small task written four ways, who does what together, and a project to build.',
  'The story': 'A small dragon adoption agency, and the reason it needs help.', 'One framework': 'The agency run by each framework alone, and where each one stops.',
  'Two together': 'Six pairs: what one adds to the other.', 'Three together': 'Four teams of three, and whether the third is worth it.', 'All four': 'Everything at once, and the day you hand over.', Practice: 'Questions from every lesson, and the words, one at a time.',
}
const problems = [], bad = (where, what) => problems.push(`${where}: ${what}`)
for (const g of GROUPS) if (!(g.title in ABOUT)) bad('build.mjs', `say what ${g.title} is about`)

// How long a lesson takes: 200 words a minute, without the long lists of links, and time to try things.
for (const page of PAGES.filter((p) => p.level)) { const text = html(page.id), count = (part) => part.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length; page.minutes = Math.max(2, Math.round(count(text.replace(/<details class="docs-map"[\s\S]*?<\/details>/g, ' ')) / 200 + 1.5 * (text.match(/<(step-diagram|live-chart|quick-check|try-code|agency-demo)/g) ?? []).length)) }
files.set('minutes.js', `// Made by the build. Do not edit by hand.\nexport const MINUTES = ${JSON.stringify(Object.fromEntries(PAGES.filter((p) => p.level).map((p) => [p.id, p.minutes])))};\n`)
const byId = new Map(PAGES.map((p) => [p.id, p])), paths = readPaths(readFileSync(join(import.meta.dirname, 'paths.txt'), 'utf8'), byId, bad)
const make = lists(GROUPS.map((g) => ({ ...g, about: ABOUT[g.title], items: g.items.map((i) => byId.get(i.id)) })), () => paths)
files.set('chapters/paths.html', `<h1>Choose a path</h1>\n<p class="lead">You don’t need all of this course. Pick the goal that is closest to yours and follow the list from top to bottom.</p>\n<section>${make.paths()}</section>\n`)
files.set('chapters/map.html', `<h1>Every lesson</h1>\n<p class="lead">All modules in order, with the level and length of every lesson.</p>\n<section>${make.map()}</section>\n`)
files.set('chapters/welcome.html', html('welcome').replace(/(<!-- paths -->)[\s\S]*(<!-- \/paths -->)/, (_, a, b) => a + make.pathcards() + b))
// "Go deeper" stands before the official docs, or at the end.
deadLinks(byId, bad)
for (const { id } of PAGES) {
  const now = html(id), bare = now.replace(/<!-- deeper -->[\s\S]*?<!-- \/deeper -->\n/, ''), more = deeper(id) && `<!-- deeper -->${deeper(id)}<!-- /deeper -->\n`, at = bare.lastIndexOf('<h2>Official docs</h2>')
  const next = !more ? bare : at < 0 ? `${bare.trimEnd()}\n${more}` : bare.slice(0, at) + more + bare.slice(at)
  if (next !== now) files.set(`chapters/${id}.html`, next)
}
// The quiz and the flash cards, from the lessons and the glossary.
const inner = (part, tag) => [...part.matchAll(new RegExp(`<${tag}([^>]*)>([\\s\\S]*?)</${tag}>`, 'g'))]
const questions = PAGES.flatMap(({ id }) => inner(html(id), 'quick-check').map(([, , part]) => { const a = inner(part, 'li'); return { lesson: id, q: inner(part, 'p')[0][2], a: a.map((x) => x[2]), right: a.findIndex((x) => /right/.test(x[1])), why: inner(part, 'div')[0][2] } }))
const words = inner(html('glossary'), 'dt').map(([, , w], i) => [w.replace(/<[^>]+>/g, ''), inner(html('glossary'), 'dd')[i][2]])
if (new Set(words.map((w) => w[0])).size !== words.length) bad('glossary', 'a word is there twice')
files.set('questions.json', JSON.stringify(questions)); files.set('words.json', JSON.stringify(words))
files.set('search.json', searchIndex(PAGES.map(({ id }) => ({ id, html: html(id) })), ['Official docs', 'Go deeper'], Infinity))
problems.push(...addPages(files, { pages: PAGES, html, checked: CHECKED, scenes: SCENES, extra }))
if (problems.length) { console.error(problems.map((p) => `✘ ${p}`).join('\n')); process.exit(1) }
const old = write(files, { check: process.argv.includes('--check') })
console.log(`✔ ${PAGES.length} pages. ${old.length} files written.`)
