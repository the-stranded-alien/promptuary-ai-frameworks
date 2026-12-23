#!/usr/bin/env node
// Shows the page on this computer and builds it again when a file in content/ changes.   node tools/kit/serve.mjs [port]
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync, watch } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { ROOT, SITE, tool, TYPES } from './where.mjs'
const PORT = +process.argv[2] || tool.port
const build = () => spawnSync('node', [join(ROOT, 'tools/kit/build.mjs')], { stdio: 'inherit' })
build()
let soon; watch(join(ROOT, 'content'), () => { clearTimeout(soon); soon = setTimeout(build, 200) })
createServer((req, res) => {
  const file = join(SITE, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/\/$/, '/index.html'))
  if (!existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain', 'cache-control': 'no-store' }); res.end(readFileSync(file))
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`))
