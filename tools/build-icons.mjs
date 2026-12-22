#!/usr/bin/env node
// Writes web/static/icons.js: the few IconPark icons this course uses, as plain SVG text.
// The page has no build step, so it cannot import the React package itself.
//   node tools/build-icons.mjs        needs @icon-park/react and react-dom from any sibling app
import { existsSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '../..')
const home = ['notes', 'pdf', 'todos', 'tasks', 'markdown'].map((a) => join(ROOT, a)).find((d) => existsSync(join(d, 'node_modules/@icon-park/react')) && existsSync(join(d, 'node_modules/react-dom')))
if (!home) throw new Error('No sibling app has @icon-park/react installed. Run npm install in one of them.')
const need = createRequire(join(home, 'package.json'))
const park = need('@icon-park/react'), { createElement } = need('react'), { renderToStaticMarkup } = need('react-dom/server')

// Our name → IconPark's name. The same action uses the same icon in every Promptuary app.
const ICONS = {
  Search: 'Search', Settings: 'SettingTwo', Help: 'Help', Sun: 'Sun', Moon: 'Moon', SystemTheme: 'Computer', X: 'Close', Check: 'Check',
  Copy: 'Copy', Download: 'Download', Upload: 'Upload', Trash: 'Delete', Lock: 'Lock', Info: 'Info', Shield: 'Shield',
  Storage: 'HardDisk', Versions: 'History', Appearance: 'Platte', Menu: 'MenuUnfoldOne', Reading: 'FontSize', Link: 'LinkOne', Down: 'Down', Play: 'Play', Pause: 'PauseOne',
}
const SLOTS = ['#0a0b01', '#0a0b02', '#0a0b03', '#0a0b04']
const out = Object.entries(ICONS).map(([name, source]) => {
  const Icon = park[source]
  if (!Icon) throw new Error(`IconPark has no icon called ${source}`)
  const svg = renderToStaticMarkup(createElement(Icon, { theme: 'multi-color', size: 48, fill: SLOTS, strokeWidth: 4 })).match(/<svg[^>]*>(.*)<\/svg>/s)[1]
    .replace(/icon-[a-z0-9]+/gi, `ip-${name}`) // mask ids are random; a fixed one keeps this file the same on every run
  return `  ${name}: ${JSON.stringify(svg)},`
})
writeFileSync(join(HERE, '../web/static/icons.js'), `// Made by tools/build-icons.mjs from IconPark (Apache-2.0). Do not edit by hand.
const ICONS = {
${out.join('\n')}
};

/** An icon as HTML. Decorative: the button around it carries the name. Keep it at 16px or more, which is the multi-colour style. */
export const icon = (name, size = 18) => \`<span class="i-icon ip ip-multi-color" aria-hidden="true"><svg width="\${size}" height="\${size}" viewBox="0 0 48 48" fill="none">\${ICONS[name]}</svg></span>\`;
`)
console.log(`${out.length} icons written`)
