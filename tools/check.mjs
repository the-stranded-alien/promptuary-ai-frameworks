#!/usr/bin/env node
// Opens the published page (web/static, no backend) in real Chrome and checks every lesson.
//   node tools/check.mjs [--shots <folder>]      needs Chrome, and playwright-core and axe-core from any sibling app
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url)), SITE = join(HERE, '../web/static'), args = process.argv.slice(2)
const option = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] }
const home = [process.env.CHECK_MODULES, ...['notes', 'pdf', 'todos', 'tasks'].map((a) => join(HERE, '../..', a))].filter(Boolean).find((d) => existsSync(join(d, 'node_modules/playwright-core')) && existsSync(join(d, 'node_modules/axe-core')))
if (!home) throw new Error('playwright-core and axe-core were not found in any sibling app. Install them in a folder and set CHECK_MODULES to it.')
const need = createRequire(join(home, 'package.json')), { chromium } = need('playwright-core'), AXE = readFileSync(need.resolve('axe-core/axe.min.js'), 'utf8')
const { PAGES } = await import(join(SITE, 'chapters.js'))

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' }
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
  await context.addInitScript((s) => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; for (const k in s) localStorage.setItem(k, s[k]) } }, storage)
  const page = await context.newPage()
  page.setDefaultTimeout(process.env.CI ? 30000 : 6000)
  page.on('pageerror', (e) => problems.add(`page error: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error' && !/api\/health/.test(m.location().url)) problems.add(`console: ${m.text()} ${m.location().url}`) })
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) problems.add(`outside request: ${r.url()}`) })
  await page.goto(BASE + hash)
  await page.locator('main h1').waitFor()
  return page
}
const go = async (page, id) => { await page.evaluate((h) => { location.hash = h }, id); await page.waitForFunction((x) => document.querySelector('#menu [aria-current]')?.hash === `#${x}`, id); await page.waitForFunction(() => document.querySelector('main .next')) }
async function axe(page, where) {
  if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(AXE)
  // Reduced motion leaves a 0.01 ms transition, so a new colour is there one frame later.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const found = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }).then((r) => r.violations.map((v) => `${v.id}: ${v.nodes[0].target} ${v.nodes[0].any[0]?.message ?? ''}`.slice(0, 260))))
  for (const v of found) problems.add(`axe, ${where}: ${v}`)
}
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)

// Each look gets its own page, so they run side by side.
const LOOKS = [['light', {}], ['dark', { 'ai-frameworks-theme': 'dark' }], ['light high contrast', { 'ai-frameworks-contrast': 'high' }], ['dark high contrast', { 'ai-frameworks-theme': 'dark', 'ai-frameworks-contrast': 'high' }]]
const everyLesson = LOOKS.map(async ([look, storage]) => {
  const page = await open('', { storage })
  for (const { id } of PAGES) {
    await go(page, id)
    await axe(page, `${id}, ${look}`)
    const facts = await page.evaluate(() => ({ h1: document.querySelectorAll('h1').length, title: document.title, tips: document.querySelectorAll('[title]').length, slot: [...document.querySelectorAll('.ip svg *')].some((e) => /rgb\(10, 11, [1-4]\)/.test(getComputedStyle(e).fill + getComputedStyle(e).stroke)), empty: [...document.querySelectorAll('try-code')].filter((t) => !t.querySelector('.out')?.textContent).length }))
    want(facts.h1 === 1, `${id}: ${facts.h1} h1`); want(!facts.tips, `${id}: title= tooltip`); want(!facts.slot, `${id}: icon without a colour`); want(!facts.empty, `${id}: example without output`)
    want(!/Promptuary/.test(facts.title) && /AI Frameworks$/.test(facts.title), `${id}: title is ${facts.title}`)
  }
  for (const name of ['settings', 'help']) {
    await page.click(`#${name}-button`)
    if (name === 'settings') for (const s of ['appearance', 'reading', 'storage', 'versions', 'about']) { await page.click(`[data-section=${s}]`); await axe(page, `Settings ${s}, ${look}`) }
    else await axe(page, `Help, ${look}`)
    if (shots && name === 'settings') { await page.click('[data-section=reading]'); await page.waitForTimeout(300) }
    if (shots) await page.screenshot({ path: join(shots, `${name}-${look.replaceAll(' ', '-')}.png`) })
    await page.keyboard.press('Escape')
    want(!(await page.locator('dialog[open]').count()), `${name}: Escape does not close it`)
  }
  await page.click('#backend-button'); await axe(page, `backend dialog, ${look}`); await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k'); await page.fill('#search-dialog input', 'retry'); await page.locator('#results [role=option]').first().waitFor(); await axe(page, `search, ${look}`)
  if (shots) await page.screenshot({ path: join(shots, `search-${look.replaceAll(' ', '-')}.png`) })
})

const widths = [320, 390, 768, 900, 1100, 1440].map(async (width) => {
  const page = await open('', { width })
  for (const { id } of PAGES) { await go(page, id); const over = await wide(page); want(over <= 0, `${id} at ${width}px: ${over}px too wide`) }
  const overlap = await page.evaluate(() => { const b = [...document.querySelectorAll('.top a, .top button')].map((e) => e.getBoundingClientRect()).filter((r) => r.width); return b.some((r, i) => r.right > innerWidth + 1 || b.slice(i + 1).some((s) => r.left < s.right - 1 && s.left < r.right - 1)) })
  want(!overlap, `header overlaps at ${width}px`)
  want(!(await page.evaluate(() => [...document.querySelectorAll('.top button, .lockup')].some((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e, '::after').content === 'none'))), `something in the header is squeezed at ${width}px`)
  want((await page.evaluate(() => Math.round(document.querySelector('.top').getBoundingClientRect().height))) === 59, `header height at ${width}px`)
})

const readings = [[320, 'serif'], [390, 'atkinson'], [1280, 'grotesk'], [900, 'lora']].map(async ([width, text]) => {
  const page = await open('', { width, storage: { 'ai-frameworks-reading': JSON.stringify({ text, code: 'fira', size: 'larger', spacing: 'loose' }) } })
  want(!/Inter/.test(await page.evaluate(() => getComputedStyle(document.querySelector('main p')).fontFamily)), `${text} is not used`)
  for (const { id } of PAGES) { await go(page, id); const over = await wide(page); want(over <= 0, `${id} at ${width}px in the largest ${text}: ${over}px too wide`) }
})

const behaviour = (async () => {
  const page = await open('', { storage: { 'chapters-read': '["welcome","temporal"]' } }) // saved by the version before this one
  want((await page.locator('#menu a .done').count()) === 2, 'old progress is not kept')
  await go(page, 'agent-basics'); await page.click('.next .on'); await page.waitForFunction(() => document.querySelector('#menu [aria-current]').hash === '#patterns')
  want((await page.locator('#menu a .done').count()) === 3, 'Next does not mark a lesson as done')
  await page.keyboard.press('['); await page.waitForFunction(() => document.querySelector('#menu [aria-current]').hash === '#agent-basics')
  await page.locator('.copy').first().click(); await page.getByText('Copied.').waitFor(); want((await page.evaluate(() => navigator.clipboard.readText())).includes('count_copies'), 'copy')
  await page.keyboard.press('Control+k'); await page.fill('#search-dialog input', 'idempotency'); await page.locator('#results span').first().waitFor(); await page.keyboard.press('Enter')
  await page.waitForFunction(() => location.hash.includes('/')); await page.waitForFunction(() => { const y = document.getElementById(location.hash.split('/')[1])?.getBoundingClientRect().top; return y > 0 && y < innerHeight }).catch(() => problems.add('search does not scroll to the section'))
  await page.click('#settings-button'); await page.click('[data-section=storage]')
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=backup]')])
  await page.click('[data-act=delete]'); want(!(await page.locator('#menu a .done').count()), 'delete')
  await page.click('.toast button'); want((await page.locator('#menu a .done').count()) === 3, 'undo')
  const fresh = await open()
  await fresh.click('#settings-button'); await fresh.click('[data-section=storage]')
  await fresh.setInputFiles('#settings-dialog input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"promptuary-notes"}') })
  await fresh.getByText('This isn’t a backup from AI Frameworks.').waitFor()
  await fresh.setInputFiles('#settings-dialog input[type=file]', await file.path())
  await fresh.getByText('3 lessons added').waitFor(); want((await fresh.locator('#menu a .done').count()) === 3, 'restore')
  await fresh.click('[data-section=reading]'); await fresh.check('input[value=lora]', { force: true }); await fresh.check('input[value=large]', { force: true })
  want((await fresh.evaluate(() => { const s = getComputedStyle(document.querySelector('main .lead')); return s.fontFamily + parseFloat(s.fontSize) })) === 'Lora, serif23', 'Reading settings')
  await fresh.click('[data-section=appearance]'); await fresh.check('input[value=dark]', { force: true }); await fresh.keyboard.press('Escape'); await fresh.reload()
  want(await fresh.evaluate(() => document.documentElement.classList.contains('dark')), 'theme is not remembered')
  want(await fresh.evaluate(() => document.documentElement.dataset.text === 'lora'), 'font is not remembered'); want(/^Continue/.test(await fresh.locator('#continue').innerText()), 'continue button')
  const phone = await open('', { width: 390, height: 800 })
  await phone.click('#menu-button'); want(await phone.locator('#menu').isVisible(), 'drawer'); await axe(phone, 'drawer'); if (shots) await phone.screenshot({ path: join(shots, 'drawer.png') })
  await phone.keyboard.press('Escape'); want(!(await phone.locator('#menu').isVisible()), 'drawer does not close')
})()

// Walk through every drawing, move every slider, and try every team.
const teaching = [[390, 'dark'], [1280, 'light']].map(async ([width, scheme]) => {
  const page = await open('', { width, scheme })
  for (const { id } of PAGES) {
    await go(page, id)
    const wrong = await page.evaluate(async () => {
      const found = [], pause = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))) // see axe() above
      for (const d of document.querySelectorAll('step-diagram')) {
        const name = d.getAttribute('name'), steps = d.scene.steps.length, next = d.querySelector('.forth'), seen = new Set()
        for (let i = 0; i < steps; i++) {
          const said = d.querySelector('[role=status]').textContent, packet = d.querySelector('.packet'), step = d.scene.steps[i]
          seen.add(said)
          if (!d.querySelector('.box.on')) found.push(`${name} ${i + 1}: no box is lit`)
          if (step.go && !d.querySelector('path.line.on')) found.push(`${name} ${i + 1}: no line for ${step.go}`)
          for (const b of d.querySelectorAll('.box')) if ([...b.children].some((c) => c.offsetTop < 0 || c.offsetTop + c.offsetHeight > b.clientHeight || c.scrollWidth > b.clientWidth)) found.push(`${name}: the text of ${b.dataset.box} does not fit`)
          if (!packet.hidden) { const p = packet.getBoundingClientRect(), s = d.querySelector('.stage').getBoundingClientRect(); if (p.left < s.left - 1 || p.right > s.right + 1) found.push(`${name} ${i + 1}: the label leaves the drawing`) }
          next.click(); await pause()
        }
        if (seen.size !== steps) found.push(`${name}: ${seen.size} texts for ${steps} steps`)
        if (![...d.querySelectorAll('.box b')].every((b, i) => b.textContent === Object.values(d.scene.boxes)[i][2])) found.push(`${name}: a box lost its name`)
        if (d.at !== 0) found.push(`${name}: does not start again`)
      }
      for (const c of document.querySelectorAll('live-chart')) {
        c.scrollIntoView(); for (let i = 0; i < 150 && !c.querySelector('svg'); i++) await new Promise((r) => setTimeout(r, 20))
        if (!c.querySelector('svg')) found.push(`chart ${c.getAttribute('name')} is not drawn`)
        for (const input of c.querySelectorAll('input')) {
          const before = c.querySelector('.says').textContent
          for (const v of input.type === 'radio' ? [input.value] : [input.min, input.max]) { if (input.type === 'radio') input.checked = true; else input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); if (/NaN|undefined|Infinity/.test(c.textContent)) found.push(`chart ${c.getAttribute('name')}: ${c.querySelector('.says').textContent}`) }
          if (input.type !== 'radio' && c.querySelector('.says').textContent === before) found.push(`chart ${c.getAttribute('name')}: ${input.name} changes nothing`)
        }
      }
      for (const t of document.querySelectorAll('team-builder')) for (let i = 0; i < 16; i++) { t.picked = new Set(['pydantic_ai', 'langchain', 'langgraph', 'temporal'].filter((_, n) => i & (1 << n))); t.draw(); const a = t.querySelector('.team-out a'); if (/undefined/.test(t.textContent) || !!a !== i > 0) found.push(`team ${i}`) }
      for (const l of document.querySelectorAll('ol.trace')) if (!l.classList.contains('lanes')) found.push('a trace without lanes')
      return found
    })
    for (const w of wrong) problems.add(`${id} at ${width}px: ${w}`)
    await axe(page, `${id}, after playing, ${scheme}`)
  }
  await go(page, 'agent-basics'); await page.locator('step-diagram .play').first().click()
  await page.waitForFunction(() => document.querySelector('step-diagram').at > 0, null, { timeout: 15000 }).catch(() => problems.add('Play does not play'))
})

const pictures = shots ? [['welcome', 1280], ['pydantic-tools', 1280], ['compare', 1280], ['story', 1280], ['temporal', 1280], ['welcome', 390], ['pydantic-tools', 390], ['story', 390]].flatMap(([id, width]) => ['light', 'dark'].map(async (scheme) => { const page = await open(`#${id}`, { width, height: width < 500 ? 844 : 900, scheme }); await page.waitForTimeout(300); await page.screenshot({ path: join(shots, `${id}-${width}-${scheme}.png`) }) })) : []

const results = await Promise.allSettled([...everyLesson, ...widths, ...readings, ...teaching, behaviour, ...pictures])
for (const r of results) if (r.status === 'rejected') problems.add(`check stopped: ${r.reason.message.slice(0, 400)}`)
await browser.close(); server.close()
console.log(problems.size ? [...problems].map((p) => `✘ ${p}`).join('\n') : `✔ ${PAGES.length} lessons, 4 looks, 6 widths, drawings, charts, search, Settings, backup and progress`)
if (process.env.GITHUB_ACTIONS) for (const p of [...problems].slice(0, 10)) console.log(`::error::${p.replace(/\s+/g, ' ')}`) // shown on the run's page
process.exit(problems.size ? 1 : 0)
