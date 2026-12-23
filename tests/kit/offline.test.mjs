// The offline copy must hold every file the page needs. AI once lacked chart-list.js, so its charts failed offline.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { SITE } from '../../tools/kit/where.mjs'
const { COURSE } = await import(join(SITE, 'config.js'))

test('the offline copy has every script and style, and nothing that is missing', { skip: !COURSE.offline && 'this course has no offline copy yet' }, () => {
  const list = JSON.parse(readFileSync(join(SITE, 'sw.js'), 'utf8').match(/SHELL = (\[.*?\]);/)[1])
  assert.deepEqual(list.filter((f) => !existsSync(join(SITE, f))), [])
  const code = [...readdirSync(SITE), ...readdirSync(join(SITE, 'kit')).map((f) => `kit/${f}`)].filter((f) => /\.(js|css)$/.test(f) && f !== 'sw.js')
  assert.deepEqual(code.filter((f) => !list.includes(f)), [])
})
