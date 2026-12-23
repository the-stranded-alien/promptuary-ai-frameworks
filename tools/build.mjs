#!/usr/bin/env node
// Turns the lessons in web/static/chapters into pages with their own address, and writes the search, the sitemap and the offline worker.
//   node tools/build.mjs [--check]      --check changes nothing and fails if something is old
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addPages, write } from './kit/pages.mjs'
import { searchIndex } from './kit/search-index.mjs'
import { SITE } from './kit/where.mjs'

const { CHECKED, PAGES } = await import(join(SITE, 'course.js')), { SCENES } = await import(join(SITE, 'scenes.js'))
const html = (id) => readFileSync(join(SITE, 'chapters', `${id}.html`), 'utf8'), snippets = JSON.parse(readFileSync(join(SITE, 'data/snippets.json'), 'utf8'))
const esc = (v) => v.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
// Without JavaScript, an example is its code and what it printed.
const extra = (page) => page.replace(/<try-code name="([^"]+)"([^>]*)><\/try-code>/g, (_, name, more) => `<try-code name="${name}"${more}><noscript><pre>${esc(snippets[name].source.trim())}</pre>${snippets[name].output ? `<p>Output</p><pre>${esc(snippets[name].output)}</pre>` : ''}</noscript></try-code>`)

// How long a lesson takes: 200 words a minute, without the long lists of links, and time to try things.
for (const page of PAGES) { const text = html(page.id), count = (part) => part.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length; page.minutes = Math.max(2, Math.round(count(text.replace(/<details class="docs-map"[\s\S]*?<\/details>/g, ' ')) / 200 + 1.5 * (text.match(/<(step-diagram|live-chart|quick-check|try-code|agency-demo)/g) ?? []).length)) }
const files = new Map([['minutes.js', `// Made by the build. Do not edit by hand.\nexport const MINUTES = ${JSON.stringify(Object.fromEntries(PAGES.map((p) => [p.id, p.minutes])))};\n`], ['search.json', searchIndex(PAGES.map(({ id }) => ({ id, html: html(id) })), 'Official docs', Infinity)]])
const problems = addPages(files, { pages: PAGES, html, checked: CHECKED, scenes: SCENES, extra })
if (problems.length) { console.error(problems.map((p) => `✘ ${p}`).join('\n')); process.exit(1) }
const old = write(files, { check: process.argv.includes('--check') })
console.log(`✔ ${PAGES.length} pages. ${old.length} files written.`)
