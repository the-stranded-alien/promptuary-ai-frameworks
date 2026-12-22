#!/usr/bin/env node
// Writes web/static/vendor: the parts of ECharts (charts) and anime.js (movement) that this course uses.
// The page has no build step, so it cannot import the packages themselves.
//   node tools/build-vendor.mjs        needs echarts, animejs and esbuild from the sibling app facet
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '../..'), OUT = join(HERE, '../web/static/vendor'), home = join(ROOT, 'facet')
if (!['echarts', 'animejs', 'esbuild'].every((m) => existsSync(join(home, 'node_modules', m)))) throw new Error('facet needs echarts, animejs and esbuild. Run npm install there.')
const { build } = createRequire(join(home, 'package.json'))('esbuild')
const version = (name) => JSON.parse(readFileSync(join(home, 'node_modules', name, 'package.json'))).version

const FILES = {
  'charts.js': [`Apache ECharts ${version('echarts')} (Apache-2.0), with the Promptuary themes`, `
    import * as echarts from 'echarts/core'
    import { BarChart, LineChart, ScatterChart } from 'echarts/charts'
    import { GridComponent, LegendComponent, MarkLineComponent, TooltipComponent } from 'echarts/components'
    import { SVGRenderer } from 'echarts/renderers'
    import { registerPromptuaryThemes } from ${JSON.stringify(join(ROOT, 'brand/tokens/echarts-theme.js'))}
    echarts.use([BarChart, LineChart, ScatterChart, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, SVGRenderer])
    registerPromptuaryThemes(echarts)
    export const init = echarts.init`],
  'motion.js': [`anime.js ${version('animejs')} (MIT)`, `export { animate } from 'animejs'`],
}
mkdirSync(OUT, { recursive: true })
for (const [name, [about, contents]] of Object.entries(FILES)) {
  const { outputFiles: [file] } = await build({ stdin: { contents, resolveDir: home }, bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'none', write: false })
  writeFileSync(join(OUT, name), `/* ${about}. Made by tools/build-vendor.mjs. Do not edit by hand. */\n${file.text}`)
  console.log(name, Math.round(statSync(join(OUT, name)).size / 1024), 'KB')
}
for (const [name, file] of [['echarts', 'LICENSE'], ['animejs', 'LICENSE.md']]) writeFileSync(join(OUT, `${name}-LICENSE.txt`), readFileSync(join(home, 'node_modules', name, file)))
