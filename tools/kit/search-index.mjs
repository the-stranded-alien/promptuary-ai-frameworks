// Makes search.json: [page id, heading, text], one for each section of each page.
const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"' }
const decode = (s) => s.replace(/&(?:(amp|lt|gt|quot)|#(\d+));/g, (_, name, code) => (name ? NAMES[name] : String.fromCodePoint(+code)))
export const searchIndex = (pages, without, longest = 1500) => JSON.stringify(pages.flatMap(({ id, html }) => html.replace(/<math[\s\S]*?<\/math>/g, ' ').replace(/<h1[^>]*>[\s\S]*?<\/h1>/, '').split(/<h2[^>]*>/).map((part, i) => {
  const [heading, rest] = i ? part.split('</h2>') : ['', part]
  return [id, decode(heading.replace(/<[^>]+>/g, '')), decode(rest.replace(/<pre class="out"[\s\S]*?<\/pre>/g, ' ').replace(/heading="([^"]*)"[^>]*>/g, '>$1 ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, longest)]
}).filter(([, h]) => !without.includes(h))))
