#!/usr/bin/env node
// Writes web/static/search.json from the lessons in web/static/chapters.
//   node tools/build.mjs [--check]      --check changes nothing and fails if it is old
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { searchIndex } from './kit/search-index.mjs'
import { SITE } from './kit/where.mjs'

const { PAGES } = await import(join(SITE, 'chapters.js')), path = join(SITE, 'search.json')
const text = searchIndex(PAGES.map(({ id }) => ({ id, html: readFileSync(join(SITE, 'chapters', `${id}.html`), 'utf8') })), 'Official docs', Infinity)
let old = ''
try { old = readFileSync(path, 'utf8') } catch { /* the first time */ }
if (old !== text && process.argv.includes('--check')) { console.error('✘ search.json is older than the lessons. Run: npm run build'); process.exit(1) }
if (old !== text) writeFileSync(path, text)
console.log(`✔ ${PAGES.length} pages in the search, ${Math.round(text.length / 1024)} KB`)
