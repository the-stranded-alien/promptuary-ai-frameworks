#!/usr/bin/env node
// Opens the published page in real Chrome and checks every lesson.
// Several pages share the lessons, so all of it runs at the same time.
// What is special about a course (which lessons to try, extra checks) is in tools/course.mjs.
//   node tools/kit/check.mjs [--only look1,…,look11,sizes,use] [--all]
// Looks 1 to 4 are Calm in four themes, 5 to 8 are Bold, 9 to 11 are Sepia. From 5 on, every third lesson is checked, or on every lesson with --all, as in CI. [--shots <folder>]      needs Chrome
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cpus, loadavg } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SITE, tool, TYPES } from './where.mjs'

const args = process.argv.slice(2)
const option = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] }
// So many pages at once and no more: a crowded computer is slower, not faster.
// It also opens fewer when the computer is already busy with something else.
let free = process.env.CI ? 4 : loadavg()[0] > cpus().length * 2 ? 3 : 6; const waiting = []
const job = (work) => async (...given) => { if (free) free--; else await new Promise((r) => waiting.push(r)); try { return await work(...given) } finally { const next = waiting.shift(); if (next) next(); else free++ } }
const need = createRequire(import.meta.url), { chromium } = need('playwright-core'), AXE = readFileSync(need.resolve('axe-core/axe.min.js'), 'utf8')
const { PAGES } = await import(join(SITE, 'course.js')), { COURSE, KEYS } = await import(join(SITE, 'config.js')), lesson = tool.check

const server = createServer((req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/course\//, '/') // served from a subfolder on purpose
  if (path.endsWith('/')) path += 'index.html'
  const file = join(SITE, path)
  if (!existsSync(file)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' }); res.end(readFileSync(file))
}).listen(0, '127.0.0.1')
await new Promise((r) => server.on('listening', r))
const BASE = `http://127.0.0.1:${server.address().port}/course/`
const shots = option('--shots'); if (shots) mkdirSync(shots, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' }), problems = new Set()
const want = (ok, text) => { if (!ok) problems.add(text) }

async function open(hash = '', { width = 1280, height = 820, storage = {}, scheme = 'light' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', colorScheme: scheme, permissions: ['clipboard-write', 'clipboard-read'] })
  await context.addInitScript((s) => { if (location.protocol === 'about:') return; if (!sessionStorage.seeded) { sessionStorage.seeded = 1; for (const k in s) localStorage.setItem(k, s[k]) } }, storage) // the speaker window begins as about:blank
  const page = await context.newPage()
  page.setDefaultTimeout(process.env.CI ? 30000 : 15000); page.setDefaultNavigationTimeout(40000)
  page.on('pageerror', (e) => problems.add(`page error: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error' && !lesson.expected?.test(m.location().url) && !/ERR_FAILED/.test(m.text())) problems.add(`console: ${m.text()} ${m.location().url}`) })
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) problems.add(`outside request: ${r.url()}`) })
  await page.goto(BASE + hash)
  await page.locator('main h1').waitFor()
  return page
}
const at = (page, id) => page.waitForFunction((x) => document.querySelector('#menu [aria-current]')?.dataset.id === x && document.querySelector('main').dataset.at === x && document.querySelector('main .next'), id)
const go = async (page, id) => { await page.evaluate(([kit, x]) => import(kit).then((m) => m.go(x)), [`${BASE}kit/address.js`, id]); await at(page, id) }
async function axe(page, where) {
  if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(AXE)
  // Reduced motion leaves a 0.01 ms transition, so a new colour is there one frame later.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const found = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }).then((r) => r.violations.map((v) => `${v.id}: ${v.nodes[0].target} ${v.nodes[0].any[0]?.message ?? ''}`.slice(0, 260))))
  for (const v of found) problems.add(`axe, ${where}: ${v}`)
}
/** Opens every lesson and measures how much it sticks out. All inside the page, which is ten times faster than one call each. */
const tooWide = (page) => page.evaluate(async ([kit, ids]) => {
  const found = [], { go } = await import(kit)
  for (const id of ids) {
    if (document.querySelector('main').dataset.at !== id) go(id)
    for (const end = Date.now() + 20000; document.querySelector('main').dataset.at !== id || !document.querySelector('main .next'); await new Promise((r) => setTimeout(r, 4))) if (Date.now() > end) return [...found, [id, 'did not open']]
    const over = document.documentElement.scrollWidth - innerWidth
    if (over > 0) found.push([id, `${over}px too wide`])
  }
  return found
}, [`${BASE}kit/address.js`, PAGES.map((p) => p.id)])

const only = option('--only')?.split(','), on = (name) => !only || only.includes(name) // look1 to look11, sizes, use
const PARTS = 2, share = (n) => PAGES.filter((_, i) => i % PARTS === n), parts = [...Array(PARTS).keys()]
const THEMES = [['light', {}], ['dark', { [KEYS.theme]: 'dark' }], ['light high contrast', { [KEYS.contrast]: 'high' }], ['dark high contrast', { [KEYS.theme]: 'dark', [KEYS.contrast]: 'high' }]]
const LOOKS = ['calm', 'bold'].flatMap((look) => THEMES.map(([name, storage]) => [`${look}, ${name}`, { ...storage, [KEYS.look]: look }]))
const SEPIA = { [KEYS.theme]: 'sepia' }
LOOKS.push(['calm, sepia', SEPIA], ['calm, sepia high contrast', { ...SEPIA, [KEYS.contrast]: 'high' }], ['bold, sepia', { ...SEPIA, [KEYS.look]: 'bold' }])

/** Clicks through every drawing and moves every slider of the lesson. */
const play = (page) => page.evaluate(async () => {
  const found = [], pause = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))) // see axe() above
  for (const d of document.querySelectorAll('step-diagram')) {
    const name = d.getAttribute('name'), steps = d.scene.steps.length, next = d.querySelector('.forth'), seen = new Set()
    for (const b of d.querySelectorAll('.box')) if ([...b.children].some((c) => c.offsetTop < 0 || c.offsetTop + c.offsetHeight > b.clientHeight || c.scrollWidth > b.clientWidth)) found.push(`${name}: the text of ${b.dataset.box} does not fit`)
    for (const l of d.querySelectorAll('.line-label')) { const a = l.getBoundingClientRect(); for (const b of d.querySelectorAll('.box')) { const q = b.getBoundingClientRect(); if (a.left < q.right - 4 && q.left < a.right - 4 && a.top < q.bottom - 4 && q.top < a.bottom - 4) found.push(`${name}: the label “${l.textContent}” lies on ${b.dataset.box}`) } }
    for (let i = 0; i < steps; i++) {
      const packet = d.querySelector('.packet'), step = d.scene.steps[i]
      seen.add(d.querySelector('[role=status]').textContent)
      if (!d.querySelector('.box.on')) found.push(`${name} ${i + 1}: no box is lit`)
      if (step.go && !d.querySelector('path.line.on')) found.push(`${name} ${i + 1}: no line for ${step.go}`)
      const outside = () => { const p = packet.getBoundingClientRect(), s = d.querySelector('.stage').getBoundingClientRect(); return !packet.hidden && (p.left < s.left - 1 || p.right > s.right + 1) }
      if (outside()) { await new Promise((r) => setTimeout(r, 100)); if (outside()) found.push(`${name} ${i + 1}: the label leaves the drawing`) } // the first look can still show the place before
      next.click(); await pause()
    }
    if (seen.size !== steps) found.push(`${name}: ${seen.size} texts for ${steps} steps`)
    if (d.at !== 0) found.push(`${name}: does not start again`)
  }
  for (const c of document.querySelectorAll('live-chart')) {
    const name = c.getAttribute('name')
    c.scrollIntoView(); for (let i = 0; i < 250 && !c.querySelector('svg'); i++) await new Promise((r) => setTimeout(r, 20))
    if (!c.querySelector('svg')) found.push(`chart ${name} is not drawn`)
    for (const input of c.querySelectorAll('input')) {
      const start = input.value, said = new Set()
      for (const v of input.type === 'radio' ? [input.value] : [input.min, input.max, start]) { if (input.type === 'radio') input.checked = true; else input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); said.add(c.querySelector('.says').textContent); if (/NaN|undefined|Infinity/.test(c.textContent) || /NaN/.test(c.querySelector('.canvas').innerHTML)) found.push(`chart ${name}: ${c.querySelector('.says').textContent}`) }
      if (input.type !== 'radio' && said.size < 2) found.push(`chart ${name}: ${input.name} changes nothing`)
    }
  }
  scrollTo(0, 0)
  return found
})

// Every lesson in the four looks, before and after playing.
const everyLesson = LOOKS.flatMap(([look, storage], n) => !on(`look${n + 1}`) ? [] : parts.map(job(async (part) => {
  const page = await open('', { storage })
  for (const { id } of share(part).filter((_, i) => n < 4 || i % 3 === 0 || args.includes('--all'))) {
    await go(page, id)
    if (n % 4 < 2) { for (const w of await play(page)) problems.add(`${id}: ${w}`) }
    await axe(page, `${id}, ${look}`)
    const facts = await page.evaluate(() => ({ h1: document.querySelectorAll('h1').length, title: document.title, tips: document.querySelectorAll('[title]').length, slot: [...document.querySelectorAll('.ip svg *')].some((e) => /rgb\(10, 11, [1-4]\)/.test(getComputedStyle(e).fill + getComputedStyle(e).stroke)), raw: [...document.querySelectorAll('main > :is(p,ul,ol,h1,h2,h3,.table,.remember), quick-check, step-diagram, .says')].map((e) => { const c = e.cloneNode(true); c.querySelectorAll('code').forEach((x) => x.remove()); return c.textContent }).join('\n').match(/\$[^$\d\s][^$\n]*\$|\\frac|\*\*\w|undefined/)?.[0], dead: [...document.querySelectorAll('main a[href^="#"]')].filter((a) => a.hash.includes('/') && !document.getElementById(a.hash.split('/')[1])).map((a) => a.hash) }))
    want(facts.h1 === 1, `${id}: ${facts.h1} h1`); want(!facts.tips, `${id}: title= tooltip`); want(!facts.slot, `${id}: icon without a colour`); want(!facts.raw, `${id}: raw text ${facts.raw}`)
    want(!/Promptuary/.test(facts.title) && (facts.title === COURSE.name || facts.title.endsWith(` · ${COURSE.name}`)), `${id}: title is ${facts.title}`)
  }
  if (part) return
  await go(page, lesson.next[0]); await page.click('.save'); await page.click('[data-done]'); await go(page, 'library'); await axe(page, `library, ${look}`)
  for (const name of ['settings', 'help']) {
    await page.click(`#${name}-button`)
    if (name === 'settings') for (const s of ['appearance', 'accessibility', 'reading', 'features', 'storage', 'app', 'versions', 'about']) { await page.click(`[data-section=${s}]`); await axe(page, `Settings ${s}, ${look}`) }
    else await axe(page, `Help, ${look}`)
    if (shots && name === 'settings') { await page.click('[data-section=reading]'); await page.waitForTimeout(300) }
    if (shots) await page.screenshot({ path: join(shots, `${name}-${look.replaceAll(' ', '-')}.png`) })
    await page.keyboard.press('Escape')
    want(!(await page.locator('dialog[open]').count()), `${name}: Escape does not close it`)
  }
  await page.keyboard.press('Control+k'); await page.fill('#search-dialog input', COURSE.tryWord); await page.locator('#results [role=option]').first().waitFor(); await axe(page, `search, ${look}`)
  if (shots) await page.screenshot({ path: join(shots, `search-${look.replaceAll(' ', '-')}.png`) })
})))

const widths = (on('sizes') ? [[320], [390], [768], [900], [1100], [1440], [320, 'bold'], [1000, 'bold']] : []).map(job(async ([width, look]) => {
  const page = await open('', { width, storage: look ? { [KEYS.look]: look } : {} })
  for (const [id, what] of await tooWide(page)) problems.add(`${id} at ${width}px: ${what}`)
  const overlap = await page.evaluate(() => { const b = [...document.querySelectorAll('.top a, .top button')].map((e) => e.getBoundingClientRect()).filter((r) => r.width); return b.some((r, i) => r.right > innerWidth + 1 || b.slice(i + 1).some((s) => r.left < s.right - 1 && s.left < r.right - 1)) })
  want(!overlap, `header overlaps at ${width}px`)
  want((await page.evaluate(() => Math.round(document.querySelector('.top').getBoundingClientRect().height))) === 57, `header height at ${width}px`)
}))

const readings = (on('sizes') ? [[320, 'serif'], [390, 'atkinson'], [1280, 'grotesk'], [900, 'lora']] : []).map(job(async ([width, text]) => {
  const page = await open('', { width, storage: { [KEYS.reading]: JSON.stringify({ text, code: 'fira', size: 'larger', spacing: 'loose' }) } })
  want(!/Inter/.test(await page.evaluate(() => getComputedStyle(document.querySelector('main p')).fontFamily)), `${text} is not used`)
  for (const [id, what] of await tooWide(page)) problems.add(`${id} at ${width}px in the largest ${text}: ${what}`)
}))

const behaviour = !on('use') ? [] : [job(async () => {
  const page = await open('', { storage: { [KEYS.read]: JSON.stringify(['welcome', lesson.done]) } })
  want((await page.locator('#menu a .done').count()) === 2, 'progress is not kept')
  await go(page, lesson.next[0]); await page.click('.next .on'); await at(page, lesson.next[1])
  want((await page.locator('#menu a .done').count()) === 3, 'Next does not mark a lesson as done')
  await page.keyboard.press('['); await at(page, lesson.next[0])
  const code = await page.locator(':is(.example, .codebox, try-code) .code').first().textContent(); await page.locator('.copy').first().click(); await page.getByText('Copied.').waitFor(); want((await page.evaluate(() => navigator.clipboard.readText())).trim() === code.trim(), 'copy')
  await page.keyboard.press('Control+k'); await page.fill('#search-dialog input', lesson.find); await page.locator('#results span').first().waitFor(); await page.keyboard.press('Enter')
  await page.waitForFunction(() => location.hash); await page.waitForFunction(() => { const y = document.getElementById(location.hash.slice(1))?.getBoundingClientRect().top; return y > 0 && y < innerHeight }).catch(() => problems.add('search does not scroll to the section'))
  if (PAGES.some((p) => p.id === 'paths')) { await go(page, 'paths'); want((await page.locator('.path .is-done').count()) > 0, 'paths show no ticks') }
  await page.click('#settings-button'); await page.click('[data-section=storage]')
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=backup]')])
  await page.click('[data-act=delete]'); want(!(await page.locator('#menu a .done').count()), 'delete')
  await page.click('.toast button'); want((await page.locator('#menu a .done').count()) === 3, 'undo')
  const fresh = await open()
  await fresh.click('#settings-button'); await fresh.click('[data-section=storage]')
  await fresh.setInputFiles('#settings-dialog input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"promptuary-notes"}') })
  await fresh.getByText(`This isn’t a backup from ${COURSE.called}.`).waitFor()
  await fresh.setInputFiles('#settings-dialog input[type=file]', await file.path())
  await fresh.getByText('3 lessons done').waitFor(); await axe(fresh, 'a backup before it is added'); await fresh.click('[data-act=add]'); await fresh.getByText('3 lessons added').waitFor(); want((await fresh.locator('#menu a .done').count()) === 3, 'restore')
  await fresh.click('#settings-button')
  await fresh.click('[data-section=reading]'); await fresh.check('input[value=lora]', { force: true }); await fresh.check('input[value=large]', { force: true })
  await fresh.waitForFunction(() => { const s = getComputedStyle(document.querySelector('main .lead')); return /^Lora/.test(s.fontFamily) && Math.round(parseFloat(s.fontSize)) === 23 }).catch(() => problems.add('Reading settings change nothing')) // a new size is there one frame later
  await fresh.click('[data-section=appearance]'); await fresh.check('input[value=dark]', { force: true }); await fresh.check('input[value=bold]', { force: true }); await fresh.keyboard.press('Escape'); await fresh.reload()
  want(await fresh.evaluate(() => document.documentElement.classList.contains('dark')), 'theme is not remembered'); want(await fresh.evaluate(() => document.documentElement.dataset.look === 'bold'), 'look is not remembered')
  want(await fresh.evaluate(() => document.documentElement.dataset.text === 'lora'), 'font is not remembered'); await fresh.locator('#continue', { hasText: 'Continue' }).waitFor().catch(() => problems.add('continue button'))
  const phone = await open('', { width: 390, height: 800 })
  await phone.click('#menu-button'); want(await phone.locator('#menu').isVisible(), 'drawer'); await axe(phone, 'drawer'); if (shots) await phone.screenshot({ path: join(shots, 'drawer.png') })
  await phone.keyboard.press('Escape'); want(!(await phone.locator('#menu').isVisible()), 'drawer does not close')
})()]

const practice = (on('use') && PAGES.some((p) => p.id === 'practice') ? LOOKS : []).map(job(async ([look, storage]) => {
  const page = await open('#practice', { storage })
  await page.click('practice-quiz form .main')
  for (let i = 0; i < 10; i++) { await page.locator('.answer-button').first().click(); if (i < 2) await axe(page, `quiz, ${look}`); if (shots && !i) await page.screenshot({ path: join(shots, `quiz-${look.replaceAll(' ', '-')}.png`) }); await page.click('.next-question') }
  want(/^\d+ of 10 right/.test(await page.locator('.quiz-question').innerText()), 'the quiz has no result'); await axe(page, `quiz result, ${look}`)
  await go(page, 'flashcards'); await page.click('.turn'); want((await page.locator('.card-what').innerText()).length > 5, 'flash card without a meaning'); await axe(page, `flash cards, ${look}`)
  await page.click('.again'); want(/^0 of/.test(await page.locator('.quiz-count').innerText()), 'Not yet counts as known'); await page.click('.turn'); await page.click('.known'); want(/^1 of/.test(await page.locator('.quiz-count').innerText()), 'flash cards do not count')
  await go(page, lesson.drawing); await page.locator('step-diagram .play').first().click()
  await page.waitForFunction(() => document.querySelector('step-diagram').at > 0, null, { timeout: 20000 }).catch(() => problems.add('Play does not play'))
}))

// Progress is never lost: not when it is damaged, and not when the browser refuses to store it.
const safe = !on('use') ? [] : [job(async () => {
  const page = await open('', { storage: { [KEYS.read]: '["welcome","broken' } })
  await page.getByText('couldn’t be read').waitFor()
  await go(page, lesson.next[0]); await page.click('.next .on')
  want((await page.evaluate((k) => localStorage.getItem(`${k}-unreadable`), KEYS.read)) === '["welcome","broken', 'damaged progress is not kept')
  await page.click('#settings-button'); await page.click('[data-section=storage]'); await axe(page, 'Settings with damaged progress')
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=damaged]')]); want(readFileSync(await file.path(), 'utf8') === '["welcome","broken', 'damaged progress cannot be downloaded')
  // Somebody who knew the look before Calm hears about it once, and can go back with one press.
  const known = await open('', { storage: { [KEYS.read]: '["welcome"]' } })
  await known.getByRole('button', { name: 'Use the bold look' }).click(); want(await known.evaluate(() => document.documentElement.dataset.look === 'bold'), 'the bold look is not one press away')
  await known.evaluate((k) => localStorage.removeItem(k), KEYS.look); await known.reload(); await known.locator('main h1').waitFor(); want(!(await known.locator('.toast').count()), 'the note about the look comes twice')
  const full = await open('')
  await full.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await go(full, lesson.next[0]); await full.click('.next .on'); await full.getByText('couldn’t be saved').waitFor()
  want((await full.locator('#menu a .done').count()) === 1, 'progress that could not be saved disappears from the screen')
})()]

// Every address: the real page, the old links, Back and Forward, a wrong address, and the page without JavaScript.
const addresses = !on('use') ? [] : [job(async () => {
  const [a, b] = lesson.next, name = (id) => PAGES.find((p) => p.id === id).name, page = await open(), h1 = () => page.locator('main h1').innerText()
  const section = await page.evaluate(async ([base, id]) => { const { slug } = await import(`${base}kit/text.js`), d = new DOMParser().parseFromString(await (await fetch(`${base}chapters/${id}.html`)).text(), 'text/html'); return slug([...d.querySelectorAll('h2')].at(-1).textContent) }, [BASE, a])
  for (const [link, id, part] of [[`#${a}`, a], [`#${a}/${section}`, a, section], ['#welcome', 'welcome'], ['#library', 'library'], [`index.html#${b}`, b], [`${a}/#${section}`, a, section], [`${b}/index.html`, b], ['', 'welcome']]) {
    await page.route('**/elsewhere', (r) => r.fulfill({ contentType: 'text/html', body: '<link rel=icon href="data:,"><title>Elsewhere</title>' })); await page.goto(`${BASE}elsewhere`); await page.goto(BASE + link); await at(page, id)
    want(new URL(page.url()).pathname === new URL(id === 'welcome' ? '' : `${id}/`, BASE).pathname || link.endsWith('index.html'), `${link} ends at ${page.url()}`)
    if (part) await page.waitForFunction((s) => { const y = document.getElementById(s)?.getBoundingClientRect().top; return location.hash === `#${s}` && y < innerHeight }, part, { timeout: 5000 }).catch(() => problems.add(`${link} does not scroll to the section`)) // on a busy computer it scrolls a moment later
  }
  await go(page, a); await page.evaluate(() => scrollTo(0, 600)); await page.waitForTimeout(350); await page.click(`#menu a[data-id="${b}"]`); await at(page, b); want((await page.evaluate(() => scrollY)) === 0, 'a new lesson does not begin at the top')
  await page.goBack(); await at(page, a); want(Math.abs((await page.evaluate(() => scrollY)) - 600) < 5, 'Back forgets the place'); await page.goForward(); await at(page, b); want((await h1()) === name(b), 'Forward')
  want((await page.getAttribute('link[rel=canonical]', 'href')).endsWith(`/${b}/`), 'canonical')
  want((await (await fetch(BASE + 'sitemap.xml')).text()).split('<loc>').length - 1 === PAGES.length, 'the sitemap is not complete')
  const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage(), wrong = []
  for (const { id } of PAGES) { const html = await (await fetch(`${BASE}${id === 'welcome' ? '' : `${id}/`}`)).text(); if (!html.includes('<h1') || !html.includes('application/ld+json') || /href="#(?!page")/.test(html)) wrong.push(id) }
  want(!wrong.length, `pages with something missing: ${wrong.slice(0, 5)}`)
  await plain.goto(`${BASE}${a}/`); want((await plain.locator('main').innerText()).length > 800, 'nothing to read without JavaScript'); await plain.click('.next-link.on'); want(plain.url().endsWith(`/${b}/`), 'Next without JavaScript')
})()]

// Your library: save, mark as done, where you stopped, and the same in another tab.
const library = !on('use') ? [] : [job(async () => {
  const page = await open(`#${lesson.next[0]}`), other = await page.context().newPage(), id = lesson.next[0], text = (p) => p.locator('main').innerText()
  page.setDefaultTimeout(15000); other.setDefaultTimeout(15000)
  await other.goto(`${BASE}#library`); await other.getByText('Press Save at the top').waitFor(); await axe(other, 'the empty library')
  await page.bringToFront(); await page.click('.save'); want((await page.getAttribute('.save', 'aria-pressed')) === 'true', 'Save'); await other.locator(`.shelf a[href$="/${id}/"]`).waitFor().catch(() => problems.add('a saved lesson does not show in another tab'))
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2)); await page.waitForTimeout(100); await go(page, 'library'); want(/\d+% read, today/.test(await text(page)), 'Continue is empty')
  await go(page, id); await page.click('[data-done]'); want(/You have done this lesson/.test(await text(page)), 'Mark as done'); want((await page.locator('#menu a .done').count()) === 1, 'Mark as done shows no tick'); await axe(page, 'a lesson that is done and saved')
  await go(page, 'library'); want(!/% read/.test(await text(page)) && /1 of \d+ lessons/.test(await text(page)), 'a lesson that is done is still under Continue'); await axe(page, 'library')
  if (shots) await page.screenshot({ path: join(shots, 'library.png') })
  await page.click('[data-unsave]'); want(/Press Save at the top/.test(await text(page)), 'Remove'); await page.click('.toast button'); want((await page.locator('[data-unsave]').count()) === 1, 'Remove has no Undo')
  await page.click('[data-backup]'); await page.click('[data-act=deleteHistory]'); await page.click('#settings-button'); await page.click('#settings-dialog nav [data-section=storage]'); want(await page.isDisabled('[data-act=deleteHistory]'), 'the history is not deleted'); await page.keyboard.press('Escape'); await page.click('.toast button').catch(() => problems.add('Undo after deleting the history'))
  await go(page, id); await page.click('[data-done]'); want(!(await page.locator('#menu a .done').count()), 'Mark as not done')
  await page.setViewportSize({ width: 320, height: 700 }); await go(page, 'library'); await page.locator('[data-unsave]').waitFor(); want(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the library is too wide at 320px')
})()]

// Every setting does what it says, is still there after a reload, and can be taken back. Nothing flashes: the page is right before its first script.
const settings = !on('use') ? [] : [job(async () => {
  const page = await open(`#${lesson.next[0]}`), root = async (f) => { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); return page.evaluate(f) }, // see axe()
    section = (id) => page.click(`#settings-dialog nav [data-section=${id}]`), pick = (name, value) => page.check(`#settings-dialog input[name=${name}][value="${value}"]`, { force: true })
  await page.click('#settings-button'); await pick('theme', 'sepia'); await page.waitForFunction(() => document.documentElement.classList.contains('theme-sepia'), null, { timeout: 5000 }).catch(() => {}); const paper = await root(() => getComputedStyle(document.body).backgroundColor); want(paper === 'rgb(243, 236, 220)', `sepia is ${paper}`)
  await section('accessibility'); await pick('contrast', 'high'); want(await root(() => document.documentElement.classList.contains('high-contrast')), 'high contrast'); await pick('contrast', ''); want(!(await root(() => document.documentElement.classList.contains('high-contrast'))), 'high contrast does not follow the system again')
  const still = () => root(() => parseFloat(getComputedStyle(document.querySelector('.next-link')).transitionDuration) < 0.001); want(await still(), 'the device asks for less movement'); await pick('motion', 'full'); want(!(await still()), 'Reduce motion, Off'); await pick('motion', 'less'); want(await still(), 'Reduce motion, On')
  const width = () => root(() => document.querySelector('main > p:not(.lead, .facts, .needs)').getBoundingClientRect().width), normal = await width()
  await section('reading'); await pick('width', 'narrow'); let narrow; for (let i = 0; i < 40 && !((narrow = await width()) < normal - 20); i++) await page.waitForTimeout(50); want(narrow < normal - 20, `Column width, Narrow: ${narrow} after ${normal}`); await page.check('#justify'); want(await root(() => getComputedStyle(document.querySelector('main > p:not(.lead, .facts, .needs)')).textAlign === 'justify'), 'Justify text')
  await section('features'); await pick('rate', '1.25')
  await page.route('**/app.js', (r) => r.abort()); await page.reload({ waitUntil: 'load' })
  want(await root(() => { const d = document.documentElement; return d.classList.contains('theme-sepia') && d.dataset.width === 'narrow' && d.dataset.justify === 'on' }), 'the page flashes the normal settings first')
  await page.unroute('**/app.js'); await page.reload(); await page.locator('main h1').waitFor(); want(await still(), 'motion is not remembered')
  await page.click('#settings-button'); await section('features'); want(await page.isChecked('input[name=rate][value="1.25"]'), 'speed is not remembered')
  await section('storage'); await page.click('[data-act=reset]'); want(await root(() => { const d = document.documentElement; return !d.classList.contains('theme-sepia') && d.dataset.width === 'normal' }), 'Reset my settings')
  await page.click('.toast button'); want(await root(() => { const d = document.documentElement; return d.classList.contains('theme-sepia') && d.dataset.width === 'narrow' }), 'Reset my settings has no Undo')
  await page.click('#settings-button'); await section('app'); await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { document.title = 'asked' }; dispatchEvent(e) }); await page.click('[data-act=install]'); want((await page.title()) === 'asked', 'Install does nothing')
})()]

// Everything can be reached and seen with the keyboard alone.
const keyboard = !on('use') ? [] : [job(async () => {
  const page = await open(`#${lesson.next[0]}`), now = () => page.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e), r = e.getBoundingClientRect(); return { is: e.id || e.dataset.tool || e.className || e.tagName, inside: !!e.closest('main'), ring: s.outlineStyle !== 'none' || s.boxShadow !== 'none', seen: r.width > 0 && r.bottom > 0 && r.top < innerHeight } })
  await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Tab'); want((await now()).is === 'skip', `the first Tab reaches ${(await now()).is}, not Skip to content`)
  await page.keyboard.press('Enter'); want(await page.evaluate(() => document.activeElement.id === 'page'), 'Skip to content does not skip'); const met = new Set(), dark = new Set()
  for (let i = 0; i < 60; i++) { await page.keyboard.press('Tab'); const e = await now(); if (!e.inside) break; met.add(e.is); if (!e.ring || !e.seen) dark.add(e.is) }
  for (const tool of ['share', 'reading']) want(met.has(tool), `Tab does not reach ${tool}`)
  want(!dark.size, `the focus cannot be seen on ${[...dark].join(', ')}`)
  await page.locator('#settings-button').focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); want((await now()).is === 'settings-button', 'after a dialog the focus is lost')
  await page.locator('main').focus(); await page.keyboard.press(']'); await at(page, lesson.next[1]); await page.keyboard.press('['); await at(page, lesson.next[0])
})()]

// Practice comes back: today's words and questions are in the library and first in line.
const coming = !on('use') || !PAGES.some((p) => p.id === 'practice') ? [] : [job(async () => {
  const text = await import(pathToFileURL(join(SITE, 'kit/text.js'))), read = (f) => JSON.parse(readFileSync(join(SITE, f), 'utf8')), word = read('words.json')[0], q = read('questions.json')[0], cards = [text.cardOf(word), text.questionOf(q)].map((id) => ({ id, step: 1, due: 5, at: 5 }))
  const page = await open('#library', { storage: { [KEYS.cards]: JSON.stringify(cards) } }), step = (n) => page.evaluate(([k, i]) => JSON.parse(localStorage.getItem(k))[i].step, [KEYS.cards, n])
  await page.getByText('To repeat today').waitFor(); await axe(page, 'the library with practice'); await page.getByText('1 question you missed').waitFor(); await page.locator('.shelf a').nth(1).click()
  await page.locator('.card-word').waitFor(); want((await page.locator('.card-word').innerText()) === word[0], 'the word that is due does not come first'); await page.click('.turn'); await page.click('.known'); want((await step(0)) === 2, 'a known word does not wait longer')
  await go(page, 'practice'); await page.locator('.due button').click(); await page.locator(`.answer-button[data-n="${q.right}"]`).click(); want((await step(1)) === 2, 'a right answer does not wait longer'); await go(page, 'library'); want(!(await page.getByText('To repeat today').count()), 'the library still wants what is done')
  await page.click('#settings-button'); await page.click('#settings-dialog nav [data-section=storage]'); await page.click('[data-act=deleteCards]'); await page.click('#toast button'); want((await step(1)) === 2, 'Undo does not bring practice back')
})()]

// Finding your way: paths, filters, Continue, what ⌘K knows, Help and what's new.
const finding = !on('use') ? [] : [job(async () => {
  const ids = PAGES.filter((p) => p.level).map((p) => p.id), first = await open()
  await first.locator('.ways a').first().click(); await at(first, 'paths'); await first.waitForFunction(() => location.hash); await first.locator('.path-now a').first().click(); await first.waitForFunction(() => Number(document.querySelector('main .facts .level')?.className.at(-1)) > 0) // a new reader: two clicks to a lesson
  await first.keyboard.press('Control+k'); const input = '#search-dialog input', options = first.locator('#results [role=option]')
  await first.fill(input, 'dark'); await options.first().waitFor(); want(/Use the dark theme/.test(await options.first().innerText()), 'search does not know the dark theme'); want((await first.locator('#results mark').count()) > 0, 'search marks nothing'); await first.keyboard.press('Enter'); want(await first.evaluate(() => document.documentElement.classList.contains('dark')), 'the action from the search did nothing')
  await first.keyboard.press('Control+k'); await first.fill(input, 'line spac'); await options.filter({ hasText: 'Reading' }).first().click(); want((await first.locator('#section-title').innerText()) === 'Reading', 'search does not open Settings'); await first.keyboard.press('Escape')
  await first.keyboard.press('Control+k'); await first.fill(input, 'shortcuts'); await options.filter({ hasText: 'Help' }).first().click(); want((await first.locator('#help-dialog section:visible h3').allInnerTexts()).includes('Shortcuts'), 'search does not open Help'); await axe(first, 'Help, searched')
  await first.fill('#help-dialog input', 'zzzz'); want(/Nothing found/.test(await first.locator('#help-dialog [role=status]').innerText()), 'Help says nothing when nothing fits'); await first.fill('#help-dialog input', 'backup'); await first.locator('#help-dialog [data-open=storage]:visible').first().click(); want((await first.locator('#section-title').innerText()) === 'Storage', 'Help does not open Storage'); await first.keyboard.press('Escape')
  const seen = { [KEYS.library]: JSON.stringify({ saved: [ids[4]], history: [{ id: ids[3], at: Date.now(), progress: 60 }] }), [KEYS.read]: JSON.stringify([ids[0], ids[1]]) }
  const back = await open('', { storage: { ...seen, [KEYS.seen]: '0.1' } }); want(/^New in /.test(await back.locator('#toast').innerText()), 'an update says nothing'); await back.click('#toast button'); want((await back.locator('#section-title').innerText()) === 'Versions', 'the toast does not open Versions'); await back.keyboard.press('Escape')
  await back.keyboard.press('Control+k'); const top = await back.locator('#results [role=option]').first().innerText(); want(/60% read, today/.test(top), `search does not begin with the last lesson but with ${top}`); await back.keyboard.press('Escape')
  want((await back.locator('#continue').innerText()).startsWith('Continue: '), 'no Continue'); await back.click('#continue'); await at(back, ids[3]); want(await back.evaluate(() => { const part = (scrollY + innerHeight) / document.documentElement.scrollHeight; return part > 0.5 && part < 0.7 }), 'Continue does not go back to the place')
  await back.reload(); await at(back, ids[3]); want((await back.locator('#toast').innerText()) === '', 'the update is told twice')
  await go(back, 'map'); const shown = () => back.locator('.map li:visible').count(), count = await shown(); await axe(back, 'the filters')
  await back.selectOption('[name=show]', 'done'); want((await shown()) === 2, 'filter: done'); await back.selectOption('[name=show]', 'saved'); want((await shown()) === 1, 'filter: saved'); await back.selectOption('[name=show]', ''); await back.selectOption('[name=level]', '3'); want((await shown()) === PAGES.filter((p) => p.level === 3).length, 'filter: level'); await back.selectOption('[name=time]', 'short'); want((await shown()) === PAGES.filter((p) => p.level === 3 && p.minutes <= 10).length, 'filter: length')
  await go(back, ids[0]); await go(back, 'map'); want((await back.locator('[name=level]').inputValue()) === '3', 'the filters are forgotten'); await back.click('.filters [type=reset]'); want((await shown()) === count, 'Show all')
  await back.setViewportSize({ width: 320, height: 700 }); want(await back.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the filters are too wide at 320px')
})()]

// On a slow computer "not in view" and "in view" can arrive in one message. The chart must still be drawn.
const slowCharts = !on('use') ? [] : [job(async () => {
  const id = PAGES.find((p) => readFileSync(join(SITE, 'chapters', `${p.id}.html`), 'utf8').includes('<live-chart'))?.id; if (!id) return
  const page = await open(); await page.context().addInitScript(() => { window.IntersectionObserver = class { constructor(tell) { this.tell = tell } observe() { setTimeout(() => this.tell([{ isIntersecting: false }, { isIntersecting: true }]), 50) } disconnect() {} } })
  await page.goto(`${BASE}${id}/`); await page.locator('live-chart svg').first().waitFor({ timeout: 10000 }).catch(() => problems.add('a chart is not drawn when it comes into view on a slow computer'))
})()]

// The reading tools. The browser's own AI is played by a stand-in here: what matters is what the page does with it.
const reader = !on('use') ? [] : [job(async () => {
  const page = await open(), id = lesson.next[0]
  await page.context().addInitScript(() => {
    window.said = []
    const speech = { getVoices: () => [], speak(u) { window.said.push(u); }, cancel() { window.said.length = 0 }, pause() { window.paused = true }, resume() { window.paused = false }, addEventListener() {} }
    Object.defineProperty(window, 'speechSynthesis', { value: speech, configurable: true })
    window.Summarizer = { availability: async () => 'available', create: async () => ({ summarize: async () => '* First point\n* Second <b>point</b>' }) }
    window.Translator = { availability: async () => 'available', create: async () => ({ translate: async (t) => `«${t}»` }) }
  })
  await page.goto(`${BASE}${id}/`); await at(page, id); const tool = (name) => page.locator(`.reader [data-tool=${name}]`), lead = () => page.locator('main .lead').innerText(), before = await lead(), code = await page.locator('.code').first().innerText()
  await axe(page, 'the reading tools')
  await tool('listen').click(); want((await page.evaluate(() => window.said.length)) === 1 && /Pause/.test(await tool('listen').innerText()), 'Listen'); await page.evaluate(() => window.said[0].onend()); want((await page.evaluate(() => window.said.length)) === 2, 'Listen stops after one paragraph')
  await tool('listen').click(); want(await page.evaluate(() => window.paused), 'Pause'); await tool('listen').click(); want(!(await page.evaluate(() => window.paused)), 'Go on'); await tool('stop').click(); want(/Listen/.test(await tool('listen').innerText()) && !(await page.locator('.being-read').count()), 'Stop')
  await tool('summarise').click(); await page.locator('.summary li').first().waitFor(); want((await page.locator('.summary li').allInnerTexts()).join('|') === 'First point|Second <b>point</b>', 'Summarise'); await axe(page, 'a summary'); await page.click('[data-tool=close]')
  await tool('translate').click(); await page.getByText('Translated on your device').waitFor(); want((await lead()).startsWith('«'), 'Translate'); want((await page.locator('.code').first().innerText()) === code && !(await page.locator('main code, main math, main step-diagram, main quick-check').allTextContents()).some((t) => t.includes('«')), 'code, a formula, a drawing or a question was translated')
  await tool('translate').click(); want((await lead()) === before, 'Show the original'); want((await page.getAttribute('main', 'lang')) === null, 'the language of the page is still another one')
  await tool('share').click(); await page.getByText('The link is copied').waitFor(); want((await page.evaluate(() => navigator.clipboard.readText())).endsWith(`promptuary.in/${id}/`), 'Share')
  want((await page.getAttribute('.mistakes a', 'href')).includes('/issues/new?title=Mistake'), 'Report a mistake')
  await page.evaluate(() => scrollTo(0, 1e6)); await page.waitForTimeout(100); want(/scaleX\((1|0\.9)/.test(await page.getAttribute('.read-line', 'style')), 'the line does not show how far you have read')
  await page.click('#settings-button'); await page.click('#settings-dialog nav [data-section=features]'); await axe(page, 'Settings features with AI'); await page.selectOption('#language', 'ja'); want(/Japanese/.test(await tool('translate').innerText()), 'Translate into'); await page.check('#hide-ai'); want(!(await page.locator('.tool.ai').count()) && !(await page.locator('#language').count()), 'Hide AI features'); await page.keyboard.press('Escape')
  await page.evaluate((k) => { document.documentElement.dataset.look = 'bold'; localStorage.setItem(k, 'bold'); dispatchEvent(new Event('beforeprint')) }, KEYS.look); want(await page.evaluate(() => document.documentElement.dataset.look === 'calm'), 'print is not calm'); await page.emulateMedia({ media: 'print' }); want(await page.evaluate(() => ['.skip', '.top', '#menu', '.reader', '.mistakes'].every((s) => getComputedStyle(document.querySelector(s)).display === 'none')), 'buttons are printed'); await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => dispatchEvent(new Event('afterprint'))); want(await page.evaluate(() => document.documentElement.dataset.look === 'bold'), 'after printing the look has changed')
  await page.setViewportSize({ width: 320, height: 700 }); want(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the reading tools are too wide at 320px')
})()]

// The service worker keeps the course for reading without a connection.
const offline = !on('use') || !COURSE.offline ? [] : [job(async () => {
  const page = await open(), context = page.context()
  await page.evaluate((b) => navigator.serviceWorker.register(`${b}sw.js`).then(() => navigator.serviceWorker.ready), BASE)
  await page.click('#settings-button'); await page.click('[data-section=storage]'); await page.click('[data-act=offline]'); await page.getByText('Every lesson is on this device now.').waitFor({ timeout: 60000 }).catch(() => problems.add('offline: the lessons are not stored')); await page.keyboard.press('Escape')
  await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true); await page.reload(); await page.locator('main h1').waitFor(); await go(page, lesson.offline)
  want(!/couldn’t be loaded/.test(await page.locator('main').innerText()), 'offline: a lesson is missing')
  await page.goto(`${BASE}${lesson.next[1]}/`); await page.locator('main .next').waitFor(); want((await page.locator('main h1').innerText()) === PAGES.find((p) => p.id === lesson.next[1]).name, 'offline: the address of a lesson does not open')
})()]

// Slides. Nothing on any slide may stick out, on the screen or with the fonts of a PowerPoint file, at any step or with any slider at its ends.
const fits = !on('use') ? [] : [false, true].map(job(async (file) => {
  const page = await open()
  const [bad, sure, count] = await page.evaluate(async ([base, asFile]) => {
    const d = await import(`${base}kit/deck.js`); await d.loadCharts(); const deck = await d.getDeck('course', 'welcome'), found = []
    for (const [i, s] of deck.entries()) { for (const t of new Set(d.troubles(s, asFile))) found.push(`${s.page.id}, slide “${s.title}”: ${t}`); if (i % 50 === 0) await new Promise((r) => setTimeout(r)) }
    const long = { page: deck[0].page, title: 'Too long', notes: '', layout: 'points', html: `<ul>${'<li>A point</li>'.repeat(20)}</ul>` }, wide = { ...long, layout: 'table', html: `<table><tr><td>${'W'.repeat(200).replace(/W/g, '<i style="display:inline-block;width:20px"></i>')}</td><td style="min-width:2000px">a</td></tr></table>` }
    return [found, d.troubles(long).length > 0 && d.troubles(wide).length > 0, deck.length]
  }, [BASE, file])
  want(sure, 'a slide that is too long is not noticed'); want(count > PAGES.filter((p) => p.level).length * 3, `only ${count} slides in the whole course`)
  for (const b of bad.slice(0, 20)) problems.add(`${b}${file ? ', in PowerPoint' : ''}`)
}))

const decks = PAGES.filter((p) => p.level), withBlock = PAGES.find((p) => p.slides), noBlock = PAGES.find((p) => p.id === lesson.drawing && !p.slides) ?? decks.find((p) => !p.slides && readFileSync(join(SITE, 'chapters', `${p.id}.html`), 'utf8').includes('<step-diagram')) ?? withBlock
const shown = (page) => page.locator('.scaled .slide').waitFor(), number = (page) => page.locator('.scaled .number').innerText()
const present = async (page) => { await page.evaluate(() => { const b = document.querySelector('[data-tool=slides]'); b.focus({ preventScroll: true }); b.click() }); await page.click('.slides-dialog [data-do=present]'); await shown(page) } // page.click() would scroll
const presenting = !on('use') ? [] : [withBlock, noBlock].filter(Boolean).map(job(async ({ id }) => {
  const page = await open(`#${id}`), loaded = [], done = () => page.locator('#menu a .done').count()
  page.on('request', (r) => loaded.push(new URL(r.url()).pathname)); await page.evaluate(() => scrollTo(0, 300)); const y = await page.evaluate(() => scrollY)
  await page.click('[data-tool=slides]'); await page.locator('.slides-dialog[open]').waitFor(); await axe(page, `the slides dialog, ${id}`); await page.click('.slides-dialog [data-do=present]'); await shown(page)
  const plan = await page.evaluate(async ([b, x]) => { const d = await import(`${b}kit/deck.js`); return (await d.getDeck('lesson', x)).map((s) => ({ title: s.title, stops: d.stops(s), drawing: !!s.drawing, question: s.layout === 'question' })) }, [BASE, id])
  const state = () => page.evaluate(() => ({ title: document.querySelector('.scaled h2').textContent, n: +document.querySelector('.scaled .number').textContent, step: document.querySelector('.scaled .drawing')?.at, answered: !!document.querySelector('.scaled .answered'), said: document.querySelector('.show > .sr').textContent }))
  for (const [i, s] of plan.entries()) for (let k = 0; k < s.stops; k++) {
    const now = await state(); want(now.n === i + 1 && now.title === s.title && (!s.drawing || now.step === k) && (!s.question || now.answered === k > 0), `${id}: slide ${i + 1}, step ${k + 1} shows ${JSON.stringify(now)}`)
    if (!k) want(now.said.startsWith(`Slide ${i + 1} of ${plan.length}`), `${id}: slide ${i + 1} is not announced`)
    await page.keyboard.press(['ArrowRight', 'Space', 'PageDown'][(i + k) % 3])
  }
  want((await state()).n === plan.length, `${id}: Next goes beyond the last slide`)
  for (let i = plan.reduce((n, s) => n + s.stops, 0); i > 1; i--) await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'PageUp')
  const first = await state(); want(first.n === 1, `${id}: Back does not take the same steps as Next, it ends at ${first.n}`)
  const last = plan.length; for (const d of String(last)) await page.keyboard.press(d); await page.keyboard.press('Enter'); want((await state()).n === last, 'a number and Enter')
  await page.keyboard.press('Home'); want((await state()).n === 1, 'Home'); await page.keyboard.press('2'); await page.keyboard.press('Enter')
  for (const key of ['s', '[', ']', '?', 'Control+k']) await page.keyboard.press(key); want((await page.locator('dialog[open]').count()) === 1 && (await page.getAttribute('main', 'data-at')) === id && (await state()).n === 2, 'a shortcut of the course works while presenting')
  await page.keyboard.press('b'); want(await page.locator('.blackout').isVisible(), 'B'); await page.keyboard.press('b'); want(!(await page.locator('.blackout').isVisible()), 'B again')
  await page.keyboard.press('o'); await page.locator('.thumb .slide').first().waitFor(); want((await page.locator('.overview button').count()) === plan.length, 'the overview is not complete'); await axe(page, `the overview, ${id}`); await page.locator('.overview button').nth(2).click(); want((await state()).n === 3, 'a press in the overview')
  await page.keyboard.press('t'); want(await page.evaluate((k) => document.documentElement.classList.contains('dark') && !localStorage.getItem(k), KEYS.theme), 'T changes the theme of the site'); await page.keyboard.press('t'); await page.keyboard.press('t')
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab'); want(await page.evaluate(() => !!document.activeElement.closest('dialog.deck') || document.activeElement === document.body), 'the focus leaves the slides'); await page.locator('.show').focus()
  const swipe = (dx) => page.evaluate((d) => { const el = document.querySelector('.show'), t = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 }); el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(500)], changedTouches: [t(500)], bubbles: true })); el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(500 + d)], bubbles: true })) }, dx)
  await page.keyboard.press('Home'); await swipe(-200); want((await state()).n === 2, 'swipe'); await swipe(200); want((await state()).n === 1, 'swipe back')
  await page.mouse.move(300, 300); await page.mouse.move(320, 300); want(await page.locator('.deck-controls').isVisible(), 'no controls'); await page.locator('.deck-controls').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => problems.add('the controls stay')) // two seconds, and more on a busy machine
  want(await page.evaluate(() => { const e = document.querySelector('.scaled .slide').getBoundingClientRect(); return Math.abs(e.width / e.height - 16 / 9) < 0.01 && e.width <= innerWidth + 1 && e.height <= innerHeight + 1 }), 'the stage is not 16:9 inside the window')
  await page.keyboard.press('2'); await page.keyboard.press('Enter'); await page.reload(); await shown(page); want((await number(page)) === '2', 'a reload does not stay on the slide')
  await page.keyboard.press('Escape'); await page.locator('dialog.deck').waitFor({ state: 'detached' }); want(page.url() === `${BASE}${id}/` && !(await done()), 'closing: the address or the progress changed')
  await page.evaluate((to) => scrollTo(0, to), y); await present(page); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Escape'); want(Math.abs((await page.evaluate(() => scrollY)) - y) < 5 && (await page.evaluate(() => document.activeElement.dataset.tool)) === 'slides', 'closing forgets the place or the focus')
  want(!loaded.some((f) => f.endsWith('pptx.js') || f.endsWith('download.js')), 'presenting loads PowerPoint')
}))

const speaking = !on('use') ? [] : [job(async () => {
  const { id } = withBlock ?? noBlock, page = await open(`#${id}`); await present(page); await page.keyboard.press('ArrowRight')
  const [notes] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('n')]); await notes.locator('.this .slide').waitFor(); await notes.waitForTimeout(300); await axe(notes, 'the speaker window')
  want(/^2 of/.test(await notes.locator('h1').innerText()) && (await notes.locator('.said-aloud').innerText()).length > 20 && (await notes.locator('.after .slide').count()) === 1, 'the speaker window is not complete'); if (id === withBlock?.id) want((await notes.locator('.plan').innerText()).includes(`${withBlock.slides} min`), 'no planned minutes')
  await notes.keyboard.press('ArrowRight'); want(+(await number(page)) >= 2 && (await notes.locator('.this .number').innerText()) === (await number(page)), 'the two windows are not in step'); await notes.click('[data-act=back]'); want((await number(page)) === '2', 'Back in the speaker window')
  await notes.click('[data-act=pause]'); const time = await notes.locator('.clock').innerText(); await notes.waitForTimeout(1300); want((await notes.locator('.clock').innerText()) === time, 'Pause does not stop the timer'); await notes.click('[data-act=reset]'); want((await notes.locator('.clock').innerText()) === '00:00', 'Reset')
  await page.keyboard.press('Escape'); await page.waitForTimeout(200); want(notes.isClosed(), 'the speaker window stays open')
  await page.evaluate(() => { window.open = () => null }); await present(page); await page.keyboard.press('n'); want(await page.locator('.notes-here .said-aloud').isVisible(), 'no notes when the window is blocked'); await axe(page, 'notes below the slide')
})()]

// The module deck, its address, and that nothing of this is loaded before somebody asks.
const moduleDeck = !on('use') ? [] : [job(async () => {
  const asked = [], first = await browser.newContext().then((c) => c.newPage()); first.on('request', (r) => asked.push(r.url())); await first.goto(BASE); await first.locator('main h1').waitFor(); await first.waitForLoadState('networkidle'); want(!asked.some((u) => /slides\.|deck\.js|download\.js|pptx/.test(u)), 'the first page loads the slides')
  const { id, group } = withBlock ?? noBlock, page = await open(`${id}/?present=module&slide=12&clean=1`), mates = PAGES.filter((p) => p.group.id === group.id && (p.level || p.slides)); await shown(page)
  want((await number(page)) === '12' && !(await page.locator('.deck-controls').count()), 'the address does not open slide 12 without controls'); await page.reload(); await shown(page); want((await number(page)) === '12' && page.url().endsWith('?present=module&slide=12&clean=1'), 'a reload changes the address')
  const chapters = await page.evaluate(async ([b, x]) => { const d = await import(`${b}kit/deck.js`), deck = await d.getDeck('module', x); return [deck.filter((s) => s.layout === 'chapter').map((s) => s.title), [...new Set(deck.map((s) => s.page.id))]] }, [BASE, id])
  want(chapters[0].join('|') === mates.map((p) => p.name).join('|') && chapters[1].join() === mates.map((p) => p.id).join(), 'the module deck does not have all its lessons in order')
  await page.goBack().catch(() => {}); const lost = await open(`#${id}`); await lost.route('**/chapters/**', (r) => r.abort()); await lost.route('**/slides/*.json', (r) => r.abort()); await lost.click('[data-tool=slides]'); await lost.click('[data-do=present]'); await lost.getByText('The slides couldn’t be loaded').waitFor().catch(() => problems.add('nothing is said when a lesson cannot be loaded')); await lost.keyboard.press('Escape'); want(!(await lost.locator('dialog[open]').count()), 'after a mistake the slides do not close')
  await page.goto(`${BASE}${id}/`); await at(page, id); await page.keyboard.press('Control+k'); await page.fill('#search-dialog input', 'present this lesson'); await page.locator('#results [role=option]', { hasText: 'Present this lesson' }).click(); await shown(page); await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k'); await page.fill('#search-dialog input', 'download the slides'); await page.locator('#results [role=option]', { hasText: 'Download the slides' }).click(); await page.locator('.slides-dialog[open]').waitFor()
  await page.setViewportSize({ width: 320, height: 640 }); want(await page.evaluate(() => { const e = document.querySelector('.slides-body'); return e.scrollWidth <= e.clientWidth && document.documentElement.scrollWidth <= innerWidth }), 'the slides dialog is too wide at 320px')
  // A file that belongs to a lesson: the address is right in the course, and it is downloaded.
  const plain = await open(); await plain.route(`**/chapters/${id}.html`, async (r) => { const got = await r.fetch(); await r.fulfill({ response: got, body: `${await got.text()}<p><a href="files/plan.xlsx">Plan</a></p>` }) }); await go(plain, id); want(await plain.evaluate(([b]) => { const a = document.querySelector('main a[href$="plan.xlsx"]'); return a.href === `${b}files/plan.xlsx` && a.hasAttribute('download') }, [BASE]), 'the address of a file is wrong')
})()]

// One slide of every layout, in every theme. What no lesson of this course uses yet is made up here.
const slideLooks = !on('use') ? [] : [['light', {}], ['dark', { theme: 'dark' }], ['sepia', { theme: 'sepia' }], ['light high contrast', {}, 'high'], ['dark high contrast', { theme: 'dark' }, 'high']].map(job(async ([name, slides, contrast]) => {
  const { id } = noBlock, page = await open(`#${id}`, { storage: { [KEYS.slides]: JSON.stringify(slides), ...(contrast ? { [KEYS.contrast]: contrast } : {}) } }); await present(page)
  const layouts = await page.evaluate(async ([b, x]) => {
    const d = await import(`${b}kit/deck.js`), deck = await d.getDeck('course', x), by = {}, base = { page: deck[0].page, title: 'A slide', notes: '' }, drawing = deck.find((s) => s.drawing); for (const s of deck) by[s.layout] ??= s
    by.title ??= (await d.getDeck('lesson', x))[0]; by.text ??= { ...base, layout: 'text', html: '<p>One <b>short</b> paragraph with <code>code</code>.</p>' }; by.demo ??= { ...base, layout: 'demo', html: '<ol><li>Open it</li><li>Press Decline</li></ol><div class="expect"><p>Nothing is sent</p></div>' }; by.beside ??= { ...base, layout: 'beside', html: '<ul><li>A point</li><li>Another</li></ul>', drawing: drawing.drawing, heading: drawing.heading }; by.remember ??= { ...base, layout: 'remember', html: '<div class="remember"><p>One thing</p></div>' }
    window.showSlide = (kind) => { const s = by[kind], el = d.drawSlide(s, { n: 1, total: 9 }); document.querySelector('.scaled').replaceChildren(el); d.settle(el); d.toStep(el, s, d.stops(s) - 1); const t = d.tooBig(el); return t }; return Object.keys(by)
  }, [BASE, id])
  for (const kind of ['title', 'chapter', 'points', 'text', 'table', 'code', 'question', 'remember', 'drawing', 'beside', 'demo']) want(layouts.includes(kind), `no slide with the layout ${kind}`)
  for (const kind of layouts) { const big = await page.evaluate((k) => window.showSlide(k), kind); want(!big, `a slide with ${kind}: ${big}`); if (kind === 'chart') await page.locator('.scaled .graph svg').waitFor(); await axe(page, `a slide with ${kind}, ${name}`); if (shots) await page.screenshot({ path: join(shots, `slide-${kind}-${name.replaceAll(' ', '-')}.png`) }) }
}))

// The files: every slide is in them, with its title and notes as text, and the PDF has one page for each slide.
const files = !on('use') ? [] : ['lesson', 'module'].map(job(async (scope) => {
  const { id, group } = withBlock ?? noBlock, page = await open(); await page.context().addInitScript(() => { window.print = () => { top.printed = document.title; top.wornAtPrint = top.document.documentElement.className } }); await page.goto(`${BASE}${id}/`); await at(page, id)
  const deck = () => page.evaluate(async ([b, s, x]) => { const d = await import(`${b}kit/deck.js`); return (await d.getDeck(s, x)).map((q) => ({ title: q.title, notes: q.notes, drawing: q.drawing, stops: d.stops(q) })) }, [BASE, scope, id])
  await page.click('[data-tool=slides]'); await page.locator('.slides-dialog[open]').waitFor(); await page.check(`.slides-dialog input[value=${scope}]`, { force: true }); const all = await deck()
  const JSZip = createRequire(need.resolve('pptxgenjs'))('jszip'), text = (xml) => [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(([, t]) => t).join(' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/\s+/g, '')
  const unpack = async () => { const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-do=pptx]')]); const zip = await JSZip.loadAsync(readFileSync(await file.path())); return { name: file.suggestedFilename(), zip, count: Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length } }
  const { name, zip, count } = await unpack(); want(new RegExp(`^${COURSE.app}-${scope === 'lesson' ? id : '[a-z0-9-]+'}\\.pptx$`).test(name), `the file is called ${name}`); want(count === all.length, `${scope}: ${count} slides in PowerPoint, ${all.length} in the deck`); want(scope === 'lesson' || name.includes(group.id.toLowerCase()), `${name} does not name the module`)
  for (const [i, s] of all.entries()) {
    const xml = await zip.file(`ppt/slides/slide${i + 1}.xml`).async('string'), note = await zip.file(`ppt/notesSlides/notesSlide${i + 1}.xml`)?.async('string')
    want(text(xml).includes(s.title.replace(/\s+/g, '')), `PowerPoint, slide ${i + 1}: no title “${s.title}”`); want(!s.notes || text(note ?? '').includes(s.notes.replace(/\s+/g, '').slice(0, 60)), `PowerPoint, slide ${i + 1}: no notes`)
    want(!s.drawing || ((xml.match(/prst="(roundRect|line)"/g) ?? []).length > 3 && !/chart|step-diagram/.test(xml)), `PowerPoint, slide ${i + 1}: the drawing has no shapes`); want(![...xml.matchAll(/<a:p>(.*?)<\/a:p>/gs)].some(([, p]) => (p.match(/<a:pPr/g) ?? []).length > 1), `PowerPoint, slide ${i + 1}: a paragraph has its settings twice`); want(!/NaN|undefined/.test(xml), `PowerPoint, slide ${i + 1}: NaN`)
    const marks = [...xml.matchAll(/<p:sp>.*?<\/p:sp>/gs)].filter(([m]) => /<a:t>[✓✕…]<\/a:t>/.test(m) && /roundRect/.test(m)).map(([m]) => +m.match(/<a:ext cx="(\d+)/)[1]); want(new Set(marks).size < 2, `PowerPoint, slide ${i + 1}: marks of different sizes`)
  }
  want(/hlinkClick/.test(await zip.file('ppt/slides/slide1.xml').async('string')) && (await zip.file('ppt/slides/_rels/slide1.xml.rels').async('string')).includes('promptuary.in/'), 'the first slide has no link to its lesson')
  const pages = async () => { await page.evaluate(() => { window.printed = '' }); await page.click('[data-do=pdf]'); await page.waitForFunction(() => window.printed, null, { timeout: 60000 }); want((await page.evaluate(() => window.printed)) === name.replace('.pptx', ''), 'the PDF has another name'); const frame = await (await page.waitForSelector('.print-frame', { state: 'attached' })).contentFrame(); want(await frame.evaluate(() => { const all = [...document.querySelectorAll('.sheet img')]; return all.length > 0 && all.every((e) => e.complete && e.naturalWidth) }), 'a logo in the PDF was not loaded yet'); want(await frame.evaluate(() => [...document.querySelectorAll('.sheet, .sheet > .slide')].every((e) => getComputedStyle(e).contain === 'strict')), 'a slide in the PDF can be cut in two'); const paper = await page.context().newPage(); await paper.goto(BASE); await paper.setContent(await frame.content()); const pdf = (await paper.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1'); await paper.close(); await frame.evaluate(() => { dispatchEvent(new Event('afterprint')) }); await page.locator('.print-frame').waitFor({ state: 'detached' }); want(/MediaBox \[0 0 (959|960)[\d.]* 540/.test(pdf), `the size of a page: ${pdf.match(/MediaBox \[[^\]]*/)?.[0]}`); return (pdf.match(/\/Type \/Page\b(?!s)/g) ?? []).length }
  const plain = await pages(); want(plain === all.length, `${scope}: ${plain} pages in the PDF for ${all.length} slides`); want(!(await page.locator('.print-frame').count()) && (await page.title()).endsWith(COURSE.name), 'something of the print view is left')
  if (scope === 'module') return
  await page.locator('.slides-dialog [name=steps]').check({ force: true }); await page.locator('.slides-dialog [name=notes]').check({ force: true }); const steps = all.reduce((n, s) => n + s.stops, 0)
  want((await unpack()).count === steps, 'One slide for each step, in PowerPoint'); const noted = await pages(); want(noted === steps, `with notes and steps: ${noted} pages for ${steps}`)
  // Without the logo and the name: on the stage, in PowerPoint and in the PDF.
  const brand = () => page.locator('.scaled footer').evaluate((e) => !!e.querySelector('img') || /promptuary/i.test(e.textContent)), show = async () => { await page.click('.slides-dialog [data-do=present]'); await shown(page); const got = await brand(); await page.keyboard.press('Escape'); await page.click('[data-tool=slides]'); await page.locator('.slides-dialog[open]').waitFor(); return got }
  want(await show(), 'a slide has no logo'); await page.locator('.slides-dialog [name=plain]').check({ force: true }); want(!(await show()), 'the branding is hidden, but still on the slide'); want(await page.isChecked('.slides-dialog [name=plain]'), 'Hide Promptuary branding is not remembered')
  const bare = await unpack(); want(!/promptuary/i.test(bare.name), `without branding the file is called ${bare.name}`); for (const f of Object.keys(bare.zip.files).filter((x) => /^(docProps\/(app|core)|ppt\/slides\/slide\d+)\.xml$/.test(x))) want(!/promptuary|descr="logo/i.test(await bare.zip.file(f).async('string')), `without branding, ${f} still names Promptuary`)
  // The page behind the dialog keeps its own theme while files are made: nothing fades, and the print pages wear the theme of the slides alone.
  await page.evaluate(() => { document.documentElement.classList.contains('dark') || document.querySelector('#theme-button').click() }); await page.waitForTimeout(600)
  await page.evaluate(() => { window.faded = []; addEventListener('transitionrun', (e) => { if (!e.target.closest('.slides-dialog')) window.faded.push(`${e.target.className} ${e.propertyName}`) }, true) }); await unpack(); await page.waitForTimeout(100)
  await page.evaluate(() => { window.printed = '' }); await page.click('[data-do=pdf]'); await page.waitForFunction(() => window.printed, null, { timeout: 60000 }); const last = await (await page.waitForSelector('.print-frame', { state: 'attached' })).contentFrame()
  want(await last.evaluate(() => !document.querySelector('.sheet footer img, .sheet footer b') && !/promptuary/i.test(top.printed)), 'without branding, the PDF still names Promptuary')
  want(await page.evaluate(() => /\bdark\b/.test(window.wornAtPrint)) && await last.evaluate(() => !document.documentElement.matches('.dark, .in-costume')), 'the page takes the theme of the slides while it prints'); const faded = await page.evaluate(() => [...new Set(window.faded)]); want(!faded.length, `the page flickers while slides are downloaded: ${faded.slice(0, 3).join(', ')}`)
  await last.evaluate(() => { dispatchEvent(new Event('afterprint')) }); await page.locator('.print-frame').waitFor({ state: 'detached' })
  await page.route('**/vendor/pptx.js', (r) => r.abort()); await page.reload(); await at(page, id); await page.click('[data-tool=slides]'); want(await page.isChecked('.slides-dialog [name=steps]'), 'the settings for slides are not remembered'); await page.click('[data-do=pptx]'); await page.getByText('The PowerPoint file couldn’t be made').waitFor().catch(() => problems.add('nothing is said when PowerPoint fails'))
}))

const pictures = shots && on('use') ? lesson.pictures.flatMap(([id, width]) => ['light', 'dark'].map(job(async (scheme) => { const page = await open(`#${id}`, { width, height: width < 500 ? 844 : 900, scheme }); await page.waitForTimeout(300); await page.screenshot({ path: join(shots, `${id}-${width}-${scheme}.png`) }) }))) : []

const special = await tool.check.extra?.({ open, go, axe, want, on, job, LOOKS, PAGES, problems, shots }) ?? []
// Nothing may wait for ever: a part that is stuck says which one it is.
const LIMIT = 10 * 60000, GROUPS_ = { special, safe, everyLesson, widths, readings, practice, behaviour, settings, library, addresses, finding, coming, keyboard, slowCharts, reader, offline, fits, presenting, speaking, moduleDeck, slideLooks, files, pictures }
const results = await Promise.allSettled(Object.entries(GROUPS_).flatMap(([name, jobs]) => jobs.map((job, i) => { let timer; return Promise.race([job, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${name} ${i + 1} took longer than ten minutes`)), LIMIT) })]).finally(() => clearTimeout(timer)) })))
for (const r of results) if (r.status === 'rejected') problems.add(`check stopped: ${r.reason.message.slice(0, 400)} ${r.reason.stack?.match(/check\.mjs:\d+:\d+/)?.[0] ?? ""}`)
await browser.close(); server.close()
console.log(problems.size ? [...problems].map((p) => `✘ ${p}`).join('\n') : only ? `✔ ${only.join(', ')}` : `✔ ${PAGES.length} lessons, 2 looks, 3 themes and high contrast, 7 widths, drawings, charts, practice, search, Settings, backup, progress, offline and slides`)
if (process.env.GITHUB_ACTIONS) for (const p of [...problems].slice(0, 10)) console.log(`::error::${p.replace(/\s+/g, ' ')}`) // shown on the run's page
process.exit(problems.size ? 1 : 0)
