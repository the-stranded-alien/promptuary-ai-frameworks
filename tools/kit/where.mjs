// Where this copy of the kit is. It lives in <course>/tools/kit/, and the course describes itself in <course>/tools/course.mjs.
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
export const tool = (await import(pathToFileURL(join(ROOT, 'tools/course.mjs')))).default
export const SITE = join(ROOT, tool.site)
export const BRAND = join(ROOT, '../brand') // only on the computer where Promptuary is developed
export const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' }
