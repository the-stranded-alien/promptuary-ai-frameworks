// Writes sw.js: the page itself is kept at once, lessons when they are opened or when somebody asks for all of them.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SITE, tool } from './where.mjs'

/** `files` are the ones the build is about to write: name → text. */
export function offlineWorker(files) {
  const list = (folder, re) => (existsSync(join(SITE, folder)) ? readdirSync(join(SITE, folder)).filter((f) => re.test(f)).map((f) => join(folder, f)) : [])
  const code = [...new Set([...list('', /\.(js|css)$/), ...list('kit', /\.(js|css)$/), ...[...files.keys()].filter((f) => /^[^/]+\.js$/.test(f))])].filter((f) => f !== 'sw.js').sort()
  const data = [...files.keys()].filter((f) => /^[^/]+\.json$/.test(f)).sort()
  const shell = ['./', ...code, 'favicon.svg', 'manifest.webmanifest', ...data, ...['inter', 'inter-italic', 'jetbrains-mono', 'stix-two-math'].map((f) => `fonts/${f}.woff2`).filter((f) => existsSync(join(SITE, f))), ...list('vendor', /\.js$/), 'chapters/welcome.html']
  // The copy gets a new name when anything on the page changes.
  const now = createHash('sha256').update(readFileSync(join(SITE, 'index.html')))
  for (const f of code) now.update(files.get(f) ?? readFileSync(join(SITE, f)))
  for (const text of files.values()) now.update(text)
  return readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'sw.template.js'), 'utf8').replaceAll('__NAME__', tool.id).replace('__VERSION__', now.digest('hex').slice(0, 10)).replace('__SHELL__', JSON.stringify(shell))
}
