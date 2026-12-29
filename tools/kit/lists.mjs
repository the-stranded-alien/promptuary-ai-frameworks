// The pages made from the list of lessons: the paths, every lesson, and the cards on the first page.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SITE, tool } from './where.mjs'
const { slug } = await import(pathToFileURL(join(SITE, 'kit/text.js')))

const LEVELS = ['', 'Beginner', 'Intermediate', 'Advanced']
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const time = (minutes) => (minutes < 60 ? `${minutes} minutes` : ((h) => `about ${h} ${h === 1 ? 'hour' : 'hours'}`)(Math.round(minutes / 60)))

// --- Go deeper: lessons on related subjects in the other courses. Written by scripts/learn-links.mjs ---
const DEEPER = JSON.parse(readFileSync(join(import.meta.dirname, 'deeper.json'), 'utf8'))[tool.id] ?? {}, COURSES = { learn: 'Learn', ai: 'AI', 'ai-frameworks': 'AI Frameworks' }
export const deeper = (id) => (DEEPER[id] ? `<h2>Go deeper</h2>\n<ul class="links deeper">${DEEPER[id].map(([course, other, name]) => `<li><a href="https://${course}.promptuary.in/${other}/">${esc(name)}</a> <small>${COURSES[course]} course</small></li>`).join('')}</ul>\n` : '')
export const deadLinks = (lessons, bad) => { for (const id in DEEPER) if (!lessons.has(id)) bad('links.json', `${id} does not exist here`) }

/** paths.txt: for each path a name, a sentence, and the lessons. An empty line between two paths. */
export function readPaths(text, lessons, bad) {
  return text.trim().split(/\n\n+/).map((block) => {
    const [name, about, ...rest] = block.split('\n'), ids = rest.join(' ').split(/[\s,]+/).filter(Boolean)
    for (const id of ids) if (!lessons.has(id)) bad('paths.txt', `${id} does not exist`)
    if (new Set(ids).size !== ids.length) bad('paths.txt', `${name} has a lesson twice`)
    ids.forEach((id, i) => { for (const need of lessons.get(id)?.needs ?? []) if (ids.indexOf(need) > i) bad('paths.txt', `${name}: ${id} comes before ${need}, which it needs`) })
    return { name, about, items: ids.filter((id) => lessons.has(id)).map((id) => lessons.get(id)) }
  })
}
/** `modules` have a title, about, colour and items. */
export const lists = (modules, paths) => {
  const real = modules.filter((m) => m.items.some((l) => l.level)), size = (p) => `${p.items.length} lessons, ${time(p.items.reduce((n, l) => n + l.minutes, 0))} of reading`
  return {
    paths: () => paths().map((p) => `<h2>${esc(p.name)}</h2><p>${esc(p.about)} ${size(p)[0].toUpperCase() + size(p).slice(1)}.</p><ol class="path">${p.items.map((l) => `<li><a href="#${l.id}">${esc(l.name)}</a></li>`).join('')}</ol>`).join('\n'),
    pathcards: () => `<div class="cards ways">${paths().map((p) => `<a class="card" href="#paths/${slug(p.name)}" data-ids="${p.items.map((l) => l.id).join(' ')}" style="--fill:var(--pr-amber)"><b>${esc(p.name)}</b><span>${esc(p.about)}</span><small>${size(p)}</small></a>`).join('')}</div>`,
    map: () => real.map((m) => `<h2>${esc(m.title)}</h2><p>${esc(m.about)}</p><ul class="map">${m.items.map((l) => `<li><a href="#${l.id}">${esc(l.name)}</a>${l.level ? ` <small>${l.minutes} min</small> <span class="level l${l.level}">${LEVELS[l.level]}</span>` : ''}</li>`).join('')}</ul>`).join('\n'),
    parts: () => `<div class="cards">${real.map((m) => `<a class="card" href="#${m.items[0].id}" style="--fill:var(--pr-${m.colour})"><b>${esc(m.title)}</b><span>${esc(m.about)}</span><small>${m.items.length} lessons</small></a>`).join('')}</div>`,
  }
}
