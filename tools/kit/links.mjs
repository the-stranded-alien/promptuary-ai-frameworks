#!/usr/bin/env node
// Opens every outside link in content/ and reports the ones that don't work.
//   node tools/kit/links.mjs
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from './where.mjs'
const CONTENT = join(ROOT, 'content'), found = new Map()
for (const f of readdirSync(CONTENT).filter((f) => /\.(md|txt)$/.test(f))) for (const [url] of readFileSync(join(CONTENT, f), 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '').matchAll(/https?:\/\/[^\s)|"<>`]+/g)) if (!found.has(url) && !url.includes('…') && !/\.example\b/.test(url)) found.set(url, f)
const hosts = Map.groupBy([...found.keys()], (u) => new URL(u).host), dead = [], unsure = []
async function look(url) {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'Mozilla/5.0 (link check)' } })
      r.body?.cancel()
      if (r.ok) return
      if ([401, 403, 405, 406, 429, 503, 999].includes(r.status)) return unsure.push(`${r.status} ${url}`) // refuses robots, says nothing about the page
      if (i) dead.push(`${r.status} ${url} (${found.get(url)})`)
    } catch (e) { if (i) dead.push(`${e.name} ${url} (${found.get(url)})`) }
  }
}
// Hosts side by side, at most 3 pages of the same host at once.
// And at most 40 sites, or the connection itself becomes the problem. The largest first.
const sites = [...hosts.values()].sort((a, b) => b.length - a.length)
await Promise.all(Array.from({ length: 40 }, async () => { for (let urls; (urls = sites.shift()); ) { const queue = [...urls]; await Promise.all([1, 2, 3].map(async () => { while (queue.length) await look(queue.shift()) })) } }))
console.log(`${found.size} links on ${hosts.size} sites. ${dead.length} broken, ${unsure.length} refuse robots.`)
if (unsure.length) console.log(unsure.map((u) => `? ${u}`).join('\n'))
if (dead.length) { console.log(dead.map((d) => `✘ ${d}`).join('\n')); process.exit(1) }
