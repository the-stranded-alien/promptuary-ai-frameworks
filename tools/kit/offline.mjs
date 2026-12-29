// Writes sw.js: the page itself is kept at once, lessons when they are opened or when somebody asks for all of them.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SITE, tool } from './where.mjs'

/** `files` are the ones the build is about to write: name → text. Adds sw.js, and built.js, which says how large the whole course is. */
export function offlineWorker(files, version) {
  const list = (folder, re) => (existsSync(join(SITE, folder)) ? readdirSync(join(SITE, folder)).filter((f) => re.test(f)).map((f) => join(folder, f)) : [])
  const code = [...new Set([...list('', /\.(js|css)$/), ...list('kit', /\.(js|css)$/), ...[...files.keys()].filter((f) => /^[^/]+\.js$/.test(f))])].filter((f) => f !== 'sw.js' && f !== 'built.js').sort()
  const data = [...files.keys()].filter((f) => /^[^/]+\.json$/.test(f)).sort()
  const shell = ['./', 'library/', 'built.js', ...code, 'favicon.svg', 'manifest.webmanifest', ...data, ...['inter', 'inter-italic', 'jetbrains-mono', 'stix-two-math'].map((f) => `fonts/${f}.woff2`).filter((f) => existsSync(join(SITE, f))), ...list('vendor', /\.js$/).filter((f) => f !== 'vendor/pptx.js'), ...list('data', /\.json$/), ...list('img', /./), 'chapters/welcome.html']
  // vendor/pptx.js is large and few people need it. The worker keeps it by itself after its first use.
  // The copy gets a new name when anything on the page changes.
  const now = createHash('sha256').update(version)
  for (const f of code) now.update(files.get(f) ?? readFileSync(join(SITE, f)))
  for (const text of files.values()) now.update(text)
  const has = (name) => files.get(name) ?? readFileSync(join(SITE, name)), names = { './': 'index.html', 'library/': 'library/index.html' }
  const bytes = [...new Set([...shell.filter((n) => n !== 'built.js'), ...list('chapters', /\.html$/), ...[...files.keys()].filter((n) => /^(chapters|slides)\//.test(n))])].reduce((n, name) => n + Buffer.byteLength(has(names[name] ?? name)), 0)
  files.set('built.js', `// Made by the build. Do not edit by hand.\nexport const SIZE = "${Math.ceil(bytes / 1e6)} MB"; // every lesson, kept for reading without a connection\n`)
  files.set('sw.js', readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'sw.template.js'), 'utf8').replaceAll('__NAME__', tool.id).replace('__VERSION__', now.digest('hex').slice(0, 10)).replace('__SHELL__', JSON.stringify(shell)))
}
