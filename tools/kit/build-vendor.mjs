#!/usr/bin/env node
// Writes vendor/: the parts of ECharts (charts), anime.js (movement) and pptxgenjs (slides as PowerPoint) that this course uses.
// The page has no build step, so it cannot import the packages themselves.
//   node tools/kit/build-vendor.mjs
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { BRAND, ROOT as home, SITE } from './where.mjs'

const OUT = join(SITE, 'vendor')
if (!['echarts', 'animejs', 'pptxgenjs', 'esbuild'].every((m) => existsSync(join(home, 'node_modules', m)))) throw new Error('Run npm install first.')
const { build } = createRequire(join(home, 'package.json'))('esbuild')
const version = (name) => JSON.parse(readFileSync(join(home, 'node_modules', name, 'package.json'))).version

const FILES = {
  'charts.js': [`Apache ECharts ${version('echarts')} (Apache-2.0), with the Promptuary themes`, `
    import * as echarts from 'echarts/core'
    import { BarChart, HeatmapChart, LineChart, ScatterChart } from 'echarts/charts'
    import { GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
    import { SVGRenderer } from 'echarts/renderers'
    import { registerPromptuaryThemes } from ${JSON.stringify(join(BRAND, 'tokens/echarts-theme.js'))}
    echarts.use([BarChart, HeatmapChart, LineChart, ScatterChart, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, VisualMapComponent, SVGRenderer])
    registerPromptuaryThemes(echarts)
    export const init = echarts.init`],
  'motion.js': [`anime.js ${version('animejs')} (MIT)`, `export { animate } from 'animejs'`],
  'pptx.js': [`PptxGenJS ${version('pptxgenjs')} (MIT) with JSZip ${version('jszip')} (MIT)`, `export { default as PptxGenJS } from 'pptxgenjs'\nexport { default as JSZip } from 'jszip'`], // loaded only when somebody downloads PowerPoint
}
mkdirSync(OUT, { recursive: true })
for (const [name, [about, contents]] of Object.entries(FILES)) {
  const { outputFiles: [file] } = await build({ stdin: { contents, resolveDir: home }, bundle: true, minify: true, format: 'esm', platform: 'browser', target: 'es2022', legalComments: 'none', write: false })
  writeFileSync(join(OUT, name), `/* ${about}. Made by tools/kit/build-vendor.mjs. Do not edit by hand. */\n${file.text}`)
  console.log(name, Math.round(statSync(join(OUT, name)).size / 1024), 'KB')
}
for (const [name, file] of [['echarts', 'LICENSE'], ['animejs', 'LICENSE.md'], ['pptxgenjs', 'LICENSE'], ['jszip', 'LICENSE.markdown']]) writeFileSync(join(OUT, `${name}-LICENSE.txt`), readFileSync(join(home, 'node_modules', name, file)))
