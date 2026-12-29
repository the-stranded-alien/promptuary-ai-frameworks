// The @slides block at the end of a lesson. It is taken out before the lesson is read, and becomes site/slides/<id>.json.
// The format is explained in learn-kit/README.md. The build stops at anything that would not fit on a slide.
export const MOST = { title: 60, points: 5, words: 14, rows: 6 }
const FENCE = /^```/

/** Splits a lesson into its own text and its slides. Lines between ``` are never commands. */
export function takeSlides(text, bad) {
  const lines = text.split('\n'); let open = false, from = -1, to = -1
  lines.forEach((l, i) => {
    if (FENCE.test(l)) { open = !open; return }
    if (open) return
    if (/^@slides\b/.test(l)) { if (from < 0) from = i; else bad('has two @slides blocks') } else if (/^@end\s*$/.test(l) && to < 0) to = i
  })
  if (from < 0) { if (to >= 0) bad('has an @end without @slides'); return { body: text, block: null } }
  const body = lines.slice(0, from).join('\n').trim(), minutes = +lines[from].match(/^@slides (\d+)\s*$/)?.[1]
  if (!minutes) bad(`“${lines[from]}” needs the planned minutes, such as @slides 8`)
  if (to < from) { bad('the @slides block has no @end'); return { body, block: null } }
  const after = lines.slice(to + 1).join('\n').trim()
  if (after) bad(`the @slides block must be the last thing in the lesson, but after it comes “${after.split('\n')[0]}”`)
  return { body, block: { minutes, lines: lines.slice(from + 1, to) } }
}

/** How many words somebody reads: a formula is one, and signs alone are none. */
export const countWords = (text) => text.replace(/\$[^$]+\$/g, 'x').replace(/\]\([^)]*\)/g, ']').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length

/** What a slide looks like follows from what is on it. */
function layoutOf(kinds, demo) {
  if (demo) return 'demo'
  if (!kinds.size) return 'title'
  if (kinds.has('drawing') || kinds.has('chart')) return kinds.size > 1 ? 'beside' : kinds.has('chart') ? 'chart' : 'drawing'
  for (const k of ['question', 'table', 'code', 'points']) if (kinds.has(k)) return k
  return kinds.has('text') ? 'text' : 'remember'
}

/** `make` turns pieces into HTML: line, blocks, code, question. It also knows the scenes and charts, and `plain(html)`. */
export function readSlides({ lines }, make, bad) {
  const slides = []; let now = null, open = false
  for (const l of lines) {
    if (!now?.noted && FENCE.test(l)) open = !open
    const start = open ? null : l.match(/^---(?:\s+(.*))?$/)
    if (start) { const [title = '', kind, ...rest] = (start[1] ?? '').split(' | ').map((s) => s.trim()); now = { title, kind, body: [], notes: [], noted: false }; if (rest.length || (kind !== undefined && kind !== 'demo')) bad(`slide “${title}”: only “| demo” can follow a title`); slides.push(now) }
    else if (!now) { if (l.trim()) { bad(`the first line of @slides must be a title that begins with ---, not “${l}”`); return [] } }
    else if (!open && /^\?\?\?(\s|$)/.test(l)) { now.noted = true; now.notes.push(l.slice(3).trim()) }
    else if (now.noted) now.notes.push(l.trimEnd())
    else now.body.push(l)
  }
  if (!slides.length) bad('the @slides block has no slides')
  return slides.map((s) => read(s, make, bad))
}

function read({ title, kind, body, notes }, make, tell) {
  const name = make.plain(make.line(title)), bad = (text) => tell(`slide “${name || 'without a title'}”: ${text}`), kinds = new Set(), out = [], visuals = [], demo = kind === 'demo'
  if (!name) bad('has no title')
  if (name.length > MOST.title) bad(`the title has ${name.length} characters, the most is ${MOST.title}`)
  let points = 0, prose = [], expected = []
  const flush = () => {
    const text = prose.join('\n').trim(); prose = []
    if (!text) return
    const items = [], rows = []; let last = ''
    for (const l of text.split('\n')) { // a point goes on until the next one, or an empty line
      const item = l.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/)
      if (item) items.push(item[1]); else if (/^\s*\|/.test(l)) rows.push(l); else if (l.trim() && items.length && last) items[items.length - 1] += ` ${l.trim()}`
      last = l.trim()
    }
    points += items.length
    for (const i of items) if (countWords(i) > MOST.words) bad(`a point has ${countWords(i)} words, the most is ${MOST.words}: “${i}”`)
    if (rows.length - 2 > MOST.rows) bad(`the table has ${rows.length - 2} rows, the most is ${MOST.rows}`)
    kinds.add(rows.length ? 'table' : items.length ? 'points' : 'text')
    out.push(make.blocks(text))
  }
  for (let i = 0; i < body.length; i++) {
    const l = body[i], visual = l.match(/^@(diagram|chart) (\S+) \| (.+)$/)
    if (FENCE.test(l)) {
      flush(); const [, lang, how] = l.match(/^```(\w*) ?(.*)$/), code = []
      while (++i < body.length && !FENCE.test(body[i])) code.push(body[i])
      if (/^run\b/.test(how)) bad('code on a slide is only shown. Leave out “run”')
      kinds.add('code'); out.push(make.code(lang, code.join('\n')))
    } else if (visual) {
      flush(); const [, what, id, heading] = visual, chart = what === 'chart'
      if (!(chart ? make.charts : make.scenes)[id]) bad(`there is no ${chart ? 'chart' : 'drawing'} called ${id}`)
      visuals.push({ [chart ? 'chart' : 'drawing']: id, heading: heading.trim() }); kinds.add(chart ? 'chart' : 'drawing')
    } else if (/^\?\? /.test(l)) {
      flush(); const answers = []; let why = ''
      while (/^[-+] /.test(body[i + 1] ?? '')) { i++; answers.push({ right: body[i][0] === '+', html: make.line(body[i].slice(2)) }) }
      if (/^>> /.test(body[i + 1] ?? '')) why = make.line(body[++i].slice(3)); else bad('the question needs a line that begins with >> and says why')
      if (answers.length < 2 || answers.filter((a) => a.right).length !== 1) bad('the question needs one right answer')
      kinds.add('question'); out.push(make.question(make.line(l.slice(3)), answers, why))
    } else if (/^!!! /.test(l)) { flush(); kinds.add('remember'); out.push(`<div class="remember"><p>${make.line(l.slice(4))}</p></div>`) }
    else if (/^=> /.test(l)) { flush(); if (!demo) bad('=> is the expected result of a demo. Write “| demo” after the title'); expected.push(make.line(l.slice(3))) }
    else if (/^(@|>>|\?\?|!!!|=>|#{1,6} )/.test(l)) { flush(); bad(`cannot read this line: ${l}`) } else prose.push(l)
  }
  flush()
  if (points > MOST.points) bad(`has ${points} points, the most is ${MOST.points}`)
  if (visuals.length > 1) bad('has two drawings or charts. Make two slides')
  if (kinds.has('question') && (kinds.size > 1 || demo)) bad('a question needs a slide of its own')
  if (demo && visuals.length) bad('a demo cannot hold a drawing or a chart')
  if (expected.length) out.push(`<div class="expect">${expected.map((e) => `<p>${e}</p>`).join('')}</div>`)
  return { title: name, layout: layoutOf(kinds, demo), html: out.join('\n'), notes: notes.map((n) => (n ? make.plain(make.line(n)) : '')).join('\n').trim(), ...visuals[0] }
}

/** The whole deck. Without a first or a last slide of its own it gets one: the lesson's name, and the one thing to remember. */
export function deckOf(block, { name, closing }, make, bad) {
  const slides = readSlides(block, make, bad)
  if (slides.length && slides[0].layout !== 'title') slides.unshift({ title: name, layout: 'title', html: '', notes: '' })
  if (slides.length && slides.at(-1).layout !== 'remember' && closing) slides.push({ title: 'Remember', layout: 'remember', html: `<div class="remember"><p>${closing}</p></div>`, notes: '' })
  return { minutes: block.minutes, slides }
}
