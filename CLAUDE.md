# Promptuary AI Frameworks

A course on Pydantic AI, LangChain, LangGraph and Temporal. Part of Promptuary **Learn**, amber, `ai-frameworks.promptuary.in`. Every push to `main` deploys `web/static`, and only that, to GitHub Pages (`.github/workflows/deploy.yml`). It is not the AI course (`ai.promptuary.in`), which is a separate product. How the three courses share their engine, and how to add a lesson, a path or a feature, is in the `promptuary-learn` skill (`../.claude/skills/promptuary-learn/SKILL.md`).

The rules in `../CLAUDE.md` and `../brand/BRAND.md` apply. This file adds what is special here.

## Commands

```bash
./start                                  # page + backend, live reload, http://localhost:8501
./build-ui                               # runs every example and records web/static/data (needs Temporal)
.venv/bin/python -m pytest -n 6 --dist worksteal          # needs Temporal on 7233
node tools/kit/check.mjs                 # every lesson in real Chrome: axe, widths, search, Settings
.venv/bin/python tools/build-deep.py      # after changing deep/: writes the four *-deep.html lessons
npm run build                            # after changing a lesson: writes web/static/search.json
npm test && npm run lint                 # saved data of earlier versions, search, mistakes
npm run assets                           # icons and libraries, after changing the lists in ../learn-kit. Needs ../brand
```

Run `./build-ui` after changing anything in `snippets/`, `agency/` or `web/server.py`. A test fails if the recorded data is old. CI skips the Python tests that need Temporal, so run them all before pushing. After updating a library, write `tests/requirements.txt` again: the command is at its top.

## How it is built

- `web/static/` is the whole published page. Vanilla modules, relative paths only (a subfolder address must work).
- `chapters.js` lists the lessons. `chapters/*.html` holds them. A new lesson needs both, and a test checks it.
- The four `*-deep.html` lessons are made from `deep/*.md` by `tools/build-deep.py`. Don't edit them by hand. `deep/docs.tsv` lists every official page. The build stops at a link that isn't in it, `--missing` shows pages that are only in the list at the end, and a test fails if a lesson is old.
- `web/static/kit/`, `tools/kit/` and `tests/kit/` are copies of `../learn-kit`, shared by the three courses. Never edit them here: change `../learn-kit`, then run `../scripts/sync-learn-kit.sh --write`.
- `config.js` has the name, the words, the version, the release notes and the storage names (never rename them). `course.js` gives the list in `chapters.js` to the kit. `style.css` has only what this course needs beyond `kit/kit.css`. `kit/saved.js` is the only file that touches localStorage.
- `icons.js` and `promptuary.css` are made or copied. Don't edit them by hand: change `../learn-kit/tools/build-icons.mjs` or `../brand/tokens/promptuary.css`.
- `<step-diagram name="x" heading="…">` plays a drawing from `scenes.js` (drawn by `kit/diagram.js`). `<live-chart name="x" heading="…">` shows a chart with sliders from `chart-list.js`. `<team-builder start="pydantic_ai temporal">` is in `team.js`. A test checks that every scene and chart exists and is used. Every arrow a step uses (`go`) needs a line in the scene.
- An `<ol class="trace">` whose items all start with `<span class="tag t">` (t, g, p, c or you) is drawn as lanes, one for each framework (`lanes.js`).
- `web/static/vendor/` holds ECharts and anime.js, bundled by `tools/kit/build-vendor.mjs`. Charts load only when one is near the screen.
- `<try-code name="x" heading="…">` shows `snippets/x.py` and its recorded output. `<agency-demo>` is a live office and needs the backend.

## Look

- Two looks, for every theme: **Calm** (the default, `kit/calm.css`: thin lines, no shadows, made for long reading) and **Bold** (`kit/kit.css`: ink lines, flat fills, hard shadows), chosen in Settings, Appearance. Check both after a change. Sepia works with both.
- Settings, Reading changes the fonts, size and spacing of the lessons only (`READING` in `kit/saved.js`, `[data-text]`, `[data-code]`, `[data-size]` and `[data-spacing]` in `kit/kit.css`). Header, menus and dialogs stay in Inter. In `main`, sizes must use the `--fs-*` tokens or `calc(… * var(--s, 1))`, or they won't follow the size setting.
- Fonts are self-hosted and all under the OFL: see `web/static/fonts/LICENSES.txt`.

## Writing

- Guides come before the story and never need it. Their examples use a small online bookshop, not dragons.
- The story stays simple: one agency, one process, three applicants. The logic in `agency/` may be complex.
- The advice of the course: Pydantic AI alone first (with its harness), a durable engine such as Temporal when work must not get lost, LangChain or LangGraph when you can name what they add. Keep it the same in `team.js`, `chooser.js` and the lessons that compare.
- Every claim about a framework comes from its docs or from running it. When you check the guides against new versions, change `CHECKED` in `chapters.js`.

## Don't change

- Storage names `chapters-read` and `backend-address`: they hold people's progress.
- The health name `dragon-adoption-agency` in `web/server.py`: `./backend` looks for it.
- Temporal Activity and Workflow names in `agency/`: open cases use them.

## Addresses

Every lesson is a real page, such as `/choose/`, written by the build from `tools/kit/page.template.html`. Never edit `<lesson>/index.html`, `index.html`, `404.html`, `sitemap.xml`, `robots.txt`, `built.js` or `sw.js` by hand: run `npm run build`. In the lessons a link is still `#id` or `#id/section`; the build and the page turn it into an address. Old links such as `/#id/section` must work for ever. A lesson that gets a new id loses its links, so don't rename one.

The paths are in `tools/paths.txt`. `chapters/paths.html`, `chapters/map.html` and the part of `chapters/welcome.html` between the `paths` comments are made by the build.
