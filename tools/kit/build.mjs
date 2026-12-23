#!/usr/bin/env node
// Turns content/*.md into the page: site/chapters/*.html, course.js, search.json, questions.json and words.json.
//   node tools/kit/build.mjs            write everything
//   node tools/kit/build.mjs --check    write nothing, fail if the page is older than the content
// The way lessons are written is explained in CLAUDE.md. The build stops at anything that is wrong.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import MarkdownIt from 'markdown-it'
import temml from 'temml'
import { offlineWorker } from './offline.mjs'
import { searchIndex } from './search-index.mjs'
import { ROOT, SITE, tool } from './where.mjs'

const { CHARTS } = await import(join(SITE, 'chart-list.js'))
const CONTENT = join(ROOT, 'content')
const read = (name) => readFileSync(join(CONTENT, name), 'utf8')
const problems = [], bad = (where, text) => problems.push(`${where}: ${text}`)
const SCENES = await tool.scenes(CONTENT, bad)
const outputs = existsSync(join(CONTENT, 'outputs.json')) ? JSON.parse(read('outputs.json')) : {}
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const md = new MarkdownIt({ html: true, typographer: false })
export const keyOf = (code) => createHash('sha256').update(code.trim()).digest('hex').slice(0, 16) // the same in run.py

const neat = (s) => (tool.curly ? s.replaceAll("'", '’') : s)

// --- read the modules ---

const modules = [], lessons = new Map(), usedScenes = new Set(), usedCharts = new Set()
for (const file of readdirSync(CONTENT).filter((f) => /^\d\d-.*\.md$/.test(f)).sort()) {
  const [head, ...parts] = read(file).split(/^=== /m)
  const [title, part, colour, about] = head.match(/^%% (.*)$/m)[1].split('|').map((s) => s.trim())
  const group = { id: file.slice(3, -3), title: neat(title), part, colour, about, items: [] }
  for (const text of parts) {
    const at = text.indexOf('\n'), [id, name, level, needs] = text.slice(0, at).split('|').map((s) => s.trim())
    if (lessons.has(id)) bad(id, 'this lesson exists twice')
    if (!/^[a-z0-9-]{1,60}$/.test(id)) bad(id, 'not a valid address')
    const lesson = { id, name: neat(name), level: +level || 0, needs: needs ? needs.split(',').map((s) => s.trim()) : [], body: text.slice(at + 1).trim(), group }
    lessons.set(id, lesson); group.items.push(lesson)
  }
  modules.push(group)
}

// --- one lesson ---

/** Straight quotes in prose become curly ones. Tags, code and formulas stay as they are. */
const curly = (html) => (!tool.curly ? html : html.split(/(<(?:pre|code|math|kbd|step-diagram|live-chart)\b[\s\S]*?<\/(?:pre|code|math|kbd|step-diagram|live-chart)>|<[^>]+>)/).map((s, i, all) => (i % 2 ? s : (/^<\/|^<code|^<math/.test(all[i - 1] || '') ? s.replace(/^(?:&quot;|")/, '”').replace(/^'/, '’') : s)
  .replace(/(\w|^)'(\w)/g, '$1’$2').replace(/(^|[\s([“/])'/g, '$1‘').replace(/'/g, '’')
  .replace(/(^|[\s([/])(?:&quot;|")(?=\S)/g, '$1“').replace(/&quot;|"/g, '”'))).join(''))

function maths(where, text, display) {
  try { return temml.renderToString(text.trim(), { displayMode: display, throwOnError: true, annotate: false }) } catch (e) { bad(where, `formula ${text}: ${e.message}`); return '' }
}
/** Formulas and code are taken out before Markdown sees them, and put back after. */
function inline(where, text, keep) {
  const hold = (html) => `\u0001${keep.push(html) - 1}\u0002`
  return text
    .replace(/`[^`\n]+`/g, (code) => hold(`<code>${esc(code.slice(1, -1).replace(/\\\|/g, '|'))}</code>`))
    .replace(/\\\$/g, () => hold('$'))
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => `\n\n${hold(`<div class="maths" tabindex="0" role="region" aria-label="Formula">${maths(where, m, true)}</div>`)}\n\n`)
    .replace(/\$([^$\n]+)\$/g, (_, m) => hold(`<span class="m">${maths(where, m, false)}</span>`))
}
const put = (html, keep) => { for (let i = 0; i < 4 && /\u0001/.test(html); i++) html = html.replace(/(?:<p>)?\u0001(\d+)\u0002(?:<\/p>)?/g, (all, n) => { const k = keep[n], block = /^<(div|pre|step-|live-|quick-|section|figure)/.test(k); return block ? k : all.replace(/\u0001\d+\u0002/, () => k) }); return html }
const line = (where, text) => { const keep = []; return curly(put(md.renderInline(inline(where, text, keep)), keep)) }

const questions = [], words = []
let plains = 0, formulas = 0, ran = 0, examples = 0
function render(lesson) {
  const { id } = lesson, keep = [], hold = (html) => `\n\n\u0001${keep.push(html) - 1}\u0002\n\n`, sources = []
  const named = new Set() // two boxes with the same title still need different names
  let text = `${lesson.body}\n`
  text = text.replace(/^```(\w*) ?(.*)\n([\s\S]*?)^```$/gm, (_, lang, how, code) => {
    code = code.replace(/\n$/, '')
    const [flag, ...title] = how.split(' '), runs = flag === 'run', heading = (runs ? title.join(' ') : how).trim()
    if (lang === 'out') return hold(`<pre class="plain" tabindex="0" role="region" aria-label="Text ${++plains}">${esc(code)}</pre>`)
    examples++
    const label = heading || { sh: 'Terminal', sql: 'SQL', text: 'Text', json: 'JSON', yaml: 'YAML', prompt: 'Prompt', dockerfile: 'Dockerfile', py: 'Python', js: 'JavaScript', ts: 'TypeScript', jsx: 'React', html: 'HTML', css: 'CSS', c: 'C', go: 'Go', java: 'Java', http: 'HTTP', nginx: 'nginx', hcl: 'Terraform', proto: 'Protocol Buffers', graphql: 'GraphQL', asm: 'Assembly' }[lang] || 'Code', name = named.has(label) ? `${label}, ${examples}` : label; named.add(label)
    let out = ''
    if (runs) {
      const saved = outputs[keyOf(code)]
      if (!saved) bad(id, `“${heading || code.split('\n')[0]}” has no recorded output. Run: ${tool.run}`)
      else if (!saved.ok) bad(id, `“${heading}” fails:\n${saved.out}`)
      else { ran++; out = `<p class="recorded">Output</p><pre class="out" tabindex="0" role="region" aria-label="Output of: ${esc(name)}">${esc(saved.out)}</pre>` }
    }
    const body = tool.highlight(lang, code)
    return hold(`<figure class="example"><figcaption><b>${esc(label)}</b></figcaption><pre class="code" tabindex="0" role="region" aria-label="Code: ${esc(name)}">${body}</pre>${out}</figure>`)
  })
  text = text.replace(/^\?\? (.*)\n((?:[-+] .*\n)+)>> (.*)$/gm, (_, question, answers, why) => {
    const list = answers.trim().split('\n').map((a) => ({ right: a[0] === '+', html: line(id, a.slice(2)) }))
    if (list.filter((a) => a.right).length !== 1 || list.length < 2) bad(id, `question “${question}” needs one right answer`)
    const q = { lesson: id, q: line(id, question), a: list.map((a) => a.html), right: list.findIndex((a) => a.right), why: line(id, why) }
    questions.push(q)
    return hold(`<quick-check><p>${q.q}</p><ul>${list.map((a) => `<li${a.right ? ' right' : ''}>${a.html}</li>`).join('')}</ul><div>${q.why}</div></quick-check>`)
  })
  text = text.replace(/^@diagram (\S+) \| (.*)$/gm, (_, name, heading) => { if (!SCENES[name]) bad(id, `no scene called ${name}`); usedScenes.add(name); return hold(`<step-diagram name="${name}" heading="${esc(heading)}"></step-diagram>`) })
  text = text.replace(/^@chart (\S+) \| (.*)$/gm, (_, name, heading) => { if (!CHARTS[name]) bad(id, `no chart called ${name}`); usedCharts.add(name); return hold(`<live-chart name="${name}" heading="${esc(heading)}"></live-chart>`) })
  text = text.replace(/^@src (.*?) \| (\S+)$/gm, (_, title, url) => { sources.push([title, url]); return '' })
  text = text.replace(/^!!! (.*)$/gm, (_, t) => hold(`<div class="remember"><p>${line(id, t)}</p></div>`))
  text = text.replace(/^@generate (\w+)$/gm, (_, name) => hold(`<section>${GENERATE[name]()}</section>`))
  const wrong = text.match(/^(\?\? |>> |@\w+|!!!|```).*$/m)
  if (wrong) bad(id, `cannot read this line: ${wrong[0]}`)
  let html = curly(put(md.render(inline(id, text, keep)), keep))
  html = html.replace(/<table>[\s\S]*?<\/table>/g, (t) => `<div class="table">${t.replace(/ style="text-align:(\w+)"/g, '').replace(/<th><\/th>/g, '<td></td>')}</div>`)
  let nth = 0; html = html.replace(/aria-label="Formula"/g, () => `aria-label="Formula ${++nth}"`)
  if (!/^\s*<(div|section)/.test(html)) html = html.replace('<p>', '<p class="lead">')
  for (const [, to] of html.matchAll(/href="#([^"/]+)/g)) if (!lessons.has(to)) bad(id, `links to #${to}, which does not exist`)
  for (const [, url] of html.matchAll(/href="([^"#][^"]*)"/g)) if (!/^https?:\/\//.test(url)) bad(id, `odd link ${url}`)
  if (/\u0001|\$\$|<p>\s*(\+|\|)/.test(html)) bad(id, 'something was left unread')
  const heads = [...html.matchAll(/<h2>(.*?)<\/h2>/g)].map((m) => m[1]); if (new Set(heads).size !== heads.length) bad(id, 'two sections have the same heading')
  if (lesson.level && !sources.length) bad(id, 'has no sources')
  if (sources.length) html += `<h2>Sources and further reading</h2>\n<ul class="links">${sources.map(([t, u]) => `<li><a href="${esc(u)}">${esc(t)}</a></li>`).join('')}</ul>\n`
  const plain = html.replace(/<(math|annotation|step-diagram|live-chart)[\s\S]*?<\/\1>/g, ' ').replace(/<ul class="links">[\s\S]*?<\/ul>/g, ' ').replace(/<[^>]+>/g, ' ')
  formulas += (html.match(/<math/g) || []).length
  lesson.minutes = Math.max(3, Math.round(plain.split(/\s+/).length / 190 + 1.5 * (html.match(/<(figure|step-diagram|live-chart|quick-check)/g) || []).length)) // and time to try things
  lesson.words = plain.split(/\s+/).length
  for (const need of lesson.needs) if (!lessons.has(need)) bad(id, `needs ${need}, which does not exist`)
  lesson.lead = (html.match(/<p class="lead">([\s\S]*?)<\/p>/)?.[1] || '').replace(/<[^>]+>/g, '').trim()
  return `<h1>${esc(lesson.name)}</h1>\n${html}`
}

// --- pages made from the rest ---

const LEVELS = ['', 'Beginner', 'Intermediate', 'Advanced']
const GENERATE = {
  map: () => modules.filter((m) => m.items.some((l) => l.level)).map((m) => `<h2>${esc(m.title)}</h2><p>${esc(m.about)}</p><ul class="map">${m.items.map((l) => `<li><a href="#${l.id}">${esc(l.name)}</a>${l.level ? ` <span class="level l${l.level}">${LEVELS[l.level]}</span>` : ''}</li>`).join('')}</ul>`).join('\n'),
  paths: () => read('paths.txt').trim().split(/\n\n+/).map((block) => {
    const [head, about, ...rest] = block.split('\n'), ids = rest.join(' ').split(/[\s,]+/).filter(Boolean)
    for (const i of ids) if (!lessons.has(i)) bad('paths.txt', `${i} does not exist`)
    return `<h2>${esc(head)}</h2><p>${esc(about)}</p><ol class="path">${ids.filter((i) => lessons.has(i)).map((i) => `<li><a href="#${i}">${esc(lessons.get(i).name)}</a></li>`).join('')}</ol>`
  }).join('\n'),
  parts: () => `<div class="cards">${modules.filter((m) => m.items.some((l) => l.level)).map((m) => `<a class="card" href="#${m.items[0].id}" style="--fill:var(--pr-${m.colour})"><b>${esc(m.title)}</b><span>${esc(m.about)}</span><small>${m.items.length} lessons</small></a>`).join('')}</div>`,
  words: () => {
    const all = read('glossary.txt').trim().split('\n').filter(Boolean).map((l) => { const [w, what, to] = l.split('|').map((s) => s.trim()); if (!what) bad('glossary.txt', l); if (to && !lessons.has(to)) bad('glossary.txt', `${w} links to ${to}`); return { w, what, to } }).sort((a, b) => a.w.localeCompare(b.w, 'en', { sensitivity: 'base' }))
    all.forEach((x, i) => { if (all[i + 1]?.w === x.w) bad('glossary.txt', `${x.w} is there twice`) })
    words.push(...all)
    const letters = Map.groupBy(all, (x) => (/[a-z]/i.test(x.w[0]) ? x.w[0].toUpperCase() : '0–9'))
    return [...letters].map(([letter, list]) => `<h2>${letter}</h2><dl class="words">${list.map((x) => `<div><dt>${x.to ? `<a href="#${x.to}">${esc(x.w)}</a>` : esc(x.w)}</dt><dd>${line('glossary.txt', x.what)}</dd></div>`).join('')}</dl>`).join('')
  },
}

// --- write ---

const files = new Map(tool.scenesFile ? [['scenes.js', `// Made by tools/kit/build.mjs from content/scenes-*.txt. Do not edit by hand.\nexport const SCENES = ${JSON.stringify(SCENES)};\n`]] : []), pages = [...lessons.values()]
for (const l of pages.filter((l) => !/@generate/.test(l.body))) files.set(`chapters/${l.id}.html`, render(l))
for (const l of pages.filter((l) => /@generate/.test(l.body))) files.set(`chapters/${l.id}.html`, render(l))
for (const name of Object.keys(SCENES)) if (!usedScenes.has(name)) bad(`scene ${name}`, 'is never used')
for (const name of Object.keys(CHARTS)) if (!usedCharts.has(name)) bad('charts.js', `${name} is never used`)

const { checked } = JSON.parse(read('course.json'))
files.set('course.js', `// Made by tools/kit/build.mjs. Do not edit by hand.\nexport const CHECKED = ${JSON.stringify(checked)};\nexport const GROUPS = ${JSON.stringify(modules.map((m) => ({ id: m.id, title: m.title, part: m.part, colour: m.colour, items: m.items.map((l) => ({ id: l.id, name: l.name, level: l.level, minutes: l.minutes, ...(l.needs.length ? { needs: l.needs } : {}) })) })), null, 0)};\nfor (const group of GROUPS) group.items.forEach((page, i) => Object.assign(page, { group, lesson: i + 1 }));\nexport const PAGES = GROUPS.flatMap((g) => g.items);\n`)
files.set('search.json', searchIndex(pages.map((l) => ({ id: l.id, html: files.get(`chapters/${l.id}.html`) })), 'Sources and further reading'))
files.set('questions.json', JSON.stringify(questions))
files.set('words.json', JSON.stringify(words.map(({ w, what }) => [w, line('words', what)])))

if (problems.length) { console.error(problems.map((p) => `✘ ${p}`).join('\n')); process.exit(1) }
const check = process.argv.includes('--check')
mkdirSync(join(SITE, 'chapters'), { recursive: true })
// The offline copy gets a new name when anything on the page changes.
files.set('sw.js', offlineWorker(files))
const old = []
for (const [name, text] of files) { const path = join(SITE, name); if (!existsSync(path) || readFileSync(path, 'utf8') !== text) { old.push(name); if (!check) writeFileSync(path, text) } }
for (const f of readdirSync(join(SITE, 'chapters'))) if (!files.has(`chapters/${f}`)) { old.push(`chapters/${f}`); if (!check) rmSync(join(SITE, 'chapters', f)) }
if (check && old.length) { console.error(`✘ The page is older than the content (${old.slice(0, 5).join(', ')}). Run: npm run build`); process.exit(1) }
const taught = pages.filter((l) => l.level)
console.log(`✔ ${modules.length} modules, ${pages.length} pages (${taught.length} lessons), ${taught.reduce((n, l) => n + l.words, 0).toLocaleString('en')} words, ${examples} code examples (${ran} run), ${formulas} formulas, ${questions.length} questions, ${usedScenes.size} drawings, ${usedCharts.size} charts, ${words.length} words in the glossary. ${old.length} files ${check ? 'old' : 'written'}.`)
