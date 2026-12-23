// What the tools in tools/kit/ need to know about this course.
export default {
  id: 'ai-frameworks', site: 'web/static',
  page: { // what search engines and shared links say
    description: "Learn Pydantic AI, LangChain, LangGraph and Temporal with short examples you can run. Then see them work together in one simple story.",
    share: "Promptuary AI Frameworks: Pydantic AI, LangChain, LangGraph and Temporal",
    header: `    <div class="lamps" id="lamps" role="status" hidden><span id="lamp-office" class="lamp">Office</span><span id="lamp-temporal" class="lamp">Temporal</span></div>
    <button id="backend-button" aria-haspopup="dialog">Connect</button>\n`,
    dialogs: '<dialog id="backend-dialog" aria-label="Backend"></dialog>\n',
  },
  check: { // which lessons the browser check tries
    done: 'temporal', next: ['agent-basics', 'patterns'], find: 'idempotency', drawing: 'agent-basics', offline: 'langgraph-deep',
    expected: /api\/health/, // there is no backend while checking, and the page looks for one
    pictures: [['welcome', 1280], ['pydantic-tools', 1280], ['compare', 1280], ['story', 1280], ['temporal', 1280], ['welcome', 390], ['pydantic-tools', 390], ['story', 390]],
    /** What only this course has: recorded examples, lanes, the team builder, the backend dialog. */
    extra: ({ open, go, axe, want, on, job, LOOKS, PAGES }) => [
      ...(on('use') ? LOOKS : []).map(job(async ([look, storage]) => { const page = await open('', { storage }); await page.click('#backend-button'); await axe(page, `backend dialog, ${look}`) })),
      ...(on('use') ? [[390, 'dark'], [1280, 'light']] : []).map(job(async ([width, scheme]) => {
        const page = await open('', { width, scheme })
        for (const { id } of PAGES) {
          await go(page, id)
          const wrong = await page.evaluate(() => {
            const found = []
            for (const d of document.querySelectorAll('step-diagram')) if (![...d.querySelectorAll('.box b')].every((b, i) => b.textContent === Object.values(d.scene.boxes)[i][2])) found.push(`${d.getAttribute('name')}: a box lost its name`)
            for (const t of document.querySelectorAll('try-code')) if (!t.querySelector('.out')?.textContent) found.push(`example ${t.getAttribute('name')} has no output`)
            for (const t of document.querySelectorAll('team-builder')) for (let i = 0; i < 16; i++) { t.picked = new Set(['pydantic_ai', 'langchain', 'langgraph', 'temporal'].filter((_, n) => i & (1 << n))); t.draw(); const a = t.querySelector('.team-out a'); if (/undefined/.test(t.textContent) || !!a !== i > 0) found.push(`team ${i}`) }
            for (const l of document.querySelectorAll('ol.trace')) if (!l.classList.contains('lanes')) found.push('a trace without lanes')
            return found
          })
          for (const w of wrong) want(false, `${id} at ${width}px: ${w}`)
        }
      })),
    ],
  },
}
