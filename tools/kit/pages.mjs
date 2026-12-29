// Writes a real page for each lesson, such as raft/index.html, so that it can be found, shared and read without JavaScript.
// Also: the first page, the library, the page for a wrong address, the sitemap and the offline worker.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { offlineWorker } from './offline.mjs'
import { SITE, tool } from './where.mjs'

const { APP_VERSION, COURSE, KEYS } = await import(pathToFileURL(join(SITE, 'config.js')))
const { slug } = await import(pathToFileURL(join(SITE, 'kit/text.js')))
const TEMPLATE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'page.template.html'), 'utf8')
const HOME = `https://${tool.id}.promptuary.in/`
const MARK = 'data-at="' // every page we write has it
const TAKEN = ['kit', 'fonts', 'vendor', 'chapters', 'img', 'data', 'api', 'library', '404', 'slides', 'files']
const LEVELS = ['', 'Beginner', 'Intermediate', 'Advanced']
const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
export const words = (html) => html.replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, n) => NAMES[n]).replace(/\s+/g, ' ').trim()
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const short = (text, most = 158) => (text.length <= most ? text : `${text.slice(0, text.lastIndexOf(' ', most - 1)).replace(/[,;:.]$/, '')}…`)
const rich = (text) => esc(text).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*([^*]+)\*/g, '<b>$1</b>')

// Files that belong to a lesson, such as templates and practice sheets, are in site/files/. A lesson links to them with [Name](files/name.xlsx).
export const isFile = (url) => /^files\/[\w-][\w.-]*(\/[\w-][\w.-]*)*$/.test(url)
/** What is wrong with the files a lesson links to. */
export const lostFiles = (id, html, there = (name) => existsSync(join(SITE, name))) => [...html.matchAll(/href="(files\/[^"]*)"/g)].filter(([, f]) => !isFile(f) || !there(f)).map(([, f]) => `${id}: the file ${f} is not in ${tool.site}/files/`)

/** A lesson as it stands in the page: links that lead somewhere, headings with names, and words in place of what needs JavaScript. */
function still(html, root, { scenes, extra = (x) => x }) {
  return extra(html)
    .replace(/href="#([a-z0-9-]+)(?:\/([^"]*))?"/g, (_, id, section) => `href="${id === 'welcome' ? root || './' : `${root}${id}/`}${section ? `#${section}` : ''}"`)
    .replace(/src="(img\/[^"]+)"/g, `src="${root}$1"`)
    .replace(/href="(files\/[^"]+)"/g, `href="${root}$1" download`)
    .replace(/<h2>([\s\S]*?)<\/h2>/g, (_, h) => `<h2 id="${slug(words(h))}">${h}</h2>`)
    .replace(/<step-diagram name="([^"]+)" heading="([^"]*)"><\/step-diagram>/g, (all, name, heading) => all.replace('></', `><noscript><p><b>${heading}</b></p><ol>${scenes[name].steps.map((s) => `<li>${rich(s.text)}</li>`).join('')}</ol></noscript></`))
    .replace(/<live-chart name="[^"]+" heading="([^"]*)"><\/live-chart>/g, (all, heading) => all.replace('></', `><noscript><p>${heading}: this chart needs JavaScript.</p></noscript></`))
}

/** `groups` and `pages` are as in course.js, `html(id)` is a lesson. Adds every page to `files`, and returns what is wrong. */
export function addPages(files, { pages, html, checked, scenes, extra }) {
  const problems = []
  const fill = (values) => TEMPLATE.replace(/\{\{([\w.]+)\}\}/g, (_, k) => { const v = k.startsWith('key.') ? KEYS[k.slice(4)] : values[k]; if (v === undefined) throw new Error(`the page has no ${k}`); return v })
  const base = { name: COURSE.name, home: HOME, robots: '', header: tool.page.header ?? '', dialogs: tool.page.dialogs ?? '', type: 'website', data: '', class: 'guide' }
  const ld = (data) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...data }).replaceAll('<', '\\u003c')}</script>\n`
  const maker = { '@type': 'Organization', name: 'Promptuary', url: 'https://promptuary.in/' }, course = { '@type': 'Course', '@id': `${HOME}#course`, name: `Promptuary ${COURSE.name}`, url: HOME, description: tool.page.description, provider: maker }
  pages.forEach((p, i) => {
    const home = p.id === 'welcome', root = home ? '' : '../', body = html(p.id), lead = words(body.match(/<p class="lead">([\s\S]*?)<\/p>/)?.[1] ?? '') || tool.page.description
    if (TAKEN.includes(p.id)) problems.push(`${p.id}: this address is taken`)
    problems.push(...lostFiles(p.id, body))
    if (home) for (const [, h] of body.matchAll(/<h2>([\s\S]*?)<\/h2>/g)) if (pages.some((x) => x.id === slug(words(h)))) problems.push(`welcome: the section “${words(h)}” has the name of a lesson, so links to it go wrong`)
    const link = (q, side, text) => (q ? `<a class="next-link ${side}" href="${q.id === 'welcome' ? root : `${root}${q.id}/`}"><small>${text}</small>${esc(q.name)}</a>` : '<span></span>')
    const facts = home ? '' : `<p class="facts" data-still><span>${esc(p.group.title)}</span>${p.level ? `<span>${LEVELS[p.level]}</span>` : ''}${p.minutes ? `<span>${p.minutes} min</span>` : ''}</p>\n`
    const url = home ? HOME : `${HOME}${p.id}/`
    files.set(home ? 'index.html' : `${p.id}/index.html`, fill({
      ...base, root, top: root || './', id: p.id, url, title: home ? COURSE.name : esc(`${p.name} · ${COURSE.name}`), share: esc(home ? tool.page.share : `${p.name} · Promptuary ${COURSE.name}`), description: esc(home ? tool.page.description : short(lead)),
      type: home ? 'website' : 'article', class: p.group.story ? 'story' : 'guide',
      data: ld(home ? { ...course, inLanguage: 'en', isAccessibleForFree: true } : { '@type': 'LearningResource', name: p.name, description: short(lead, 300), url, inLanguage: 'en', isAccessibleForFree: true, learningResourceType: 'Lesson', ...(p.level ? { educationalLevel: LEVELS[p.level] } : {}), ...(p.minutes ? { timeRequired: `PT${p.minutes}M` } : {}), dateModified: checked, isPartOf: course, publisher: maker }),
      main: `${facts}${still(body, root, { scenes, extra })}<nav class="next" aria-label="Previous and next lesson" data-still>${link(pages[i - 1], 'back', 'Back')}${link(pages[i + 1], 'on', 'Next')}</nav>`,
    }))
  })
  // The library is only in the reader's browser. This page is also the one that opens without a connection.
  const plain = { ...base, robots: '<meta name="robots" content="noindex">\n', description: esc(tool.page.description) }
  files.set('library/index.html', fill({ ...plain, root: '../', top: '../', id: '', url: `${HOME}library/`, title: `Your library · ${COURSE.name}`, share: `Your library · Promptuary ${COURSE.name}`, main: '<noscript><h1>Your library</h1><p>Your library needs JavaScript. It is kept in this browser only.</p><p><a href="../">All lessons</a></p></noscript>' }))
  files.set('404.html', `<!doctype html>
<html lang="en" data-facet="amber">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page not found · ${COURSE.name}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<script>try{var t=localStorage.getItem('${KEYS.theme}')||'system',d=document.documentElement.classList;if(t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))d.add('dark');if(t==='sepia')d.add('theme-sepia')}catch(e){}</script>
<link rel="stylesheet" href="/promptuary.css">
<link rel="stylesheet" href="/kit/kit.css">
<link rel="stylesheet" href="/kit/calm.css">
</head>
<body>
<main class="lost">
  <a class="lockup" href="/"><img src="/favicon.svg" alt="" width="28" height="28"><b>Promptuary</b><span>${COURSE.name}</span></a>
  <h1>This page isn’t here</h1>
  <p class="lead">The address may have a typing mistake, or the lesson has a new name.</p>
  <div id="near" role="status"></div>
  <p class="actions"><a class="button main" href="/">Go to the start</a>${pages.some((p) => p.id === 'map') ? '<a class="button" href="/map/">See every lesson</a>' : ''}</p>
</main>
<script type="module">
import { PAGES } from "/course.js";
import { near } from "/kit/text.js";
const found = near(decodeURIComponent(location.pathname), PAGES);
if (found.length) document.getElementById("near").innerHTML = "<p>Did you mean one of these?</p><ul>" + found.map((p) => '<li><a href="/' + (p.id === "welcome" ? "" : p.id + "/") + '">' + p.name + "</a></li>").join("") + "</ul>";
</script>
</body>
</html>
`)
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>${p.id === 'welcome' ? HOME : `${HOME}${p.id}/`}</loc><lastmod>${checked}</lastmod></url>`).join('\n')}\n</urlset>\n`)
  files.set('robots.txt', `User-agent: *\nAllow: /\nDisallow: /chapters/\n\nSitemap: ${HOME}sitemap.xml\n`)
  offlineWorker(files, APP_VERSION)
  return problems
}

/** Writes what changed and removes pages of lessons that are gone. With `check` it only says what is old. */
export function write(files, { check, chapters }) {
  const old = [], gone = (name) => { old.push(name); if (!check) rmSync(join(SITE, name), { recursive: true }) }
  for (const [name, text] of files) {
    const path = join(SITE, name)
    if (existsSync(path) && readFileSync(path, 'utf8') === text) continue
    old.push(name); if (!check) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text) }
  }
  if (chapters) for (const folder of ['chapters', 'slides']) if (existsSync(join(SITE, folder))) for (const f of readdirSync(join(SITE, folder))) if (!files.has(`${folder}/${f}`)) gone(`${folder}/${f}`)
  for (const d of readdirSync(SITE, { withFileTypes: true })) {
    const page = join(SITE, d.name, 'index.html')
    if (d.isDirectory() && !files.has(`${d.name}/index.html`) && existsSync(page) && readFileSync(page, 'utf8').includes(MARK) && readdirSync(join(SITE, d.name)).length === 1) gone(d.name)
  }
  if (check && old.length) { console.error(`✘ The page is older than the content (${old.slice(0, 5).join(', ')}). Run: npm run build`); process.exit(1) }
  return old
}
