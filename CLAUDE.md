# Promptuary AI Frameworks

A course on Pydantic AI, LangChain, LangGraph and Temporal. Part of Promptuary **Learn**, amber, `ai-frameworks.promptuary.in`. Every push to `main` deploys `web/static`, and only that, to GitHub Pages (`.github/workflows/deploy.yml`). Don't link it from the hub until asked. It is not the planned AI course (`ai.promptuary.in`), which is a separate product.

The rules in `../CLAUDE.md` and `../brand/BRAND.md` apply. This file adds what is special here.

## Commands

```bash
./start                                  # page + backend, live reload, http://localhost:8501
./build-ui                               # runs every example and records web/static/data (needs Temporal)
.venv/bin/python -m pytest -n 6          # needs Temporal on 7233
node tools/check.mjs                     # every lesson in real Chrome: axe, widths, search, Settings
node tools/build-icons.mjs               # after changing the icon list
```

Run `./build-ui` after changing anything in `snippets/`, `agency/` or `web/server.py`. A test fails if the recorded data is old. CI does not run the Python tests, so run them before pushing.

## How it is built

- `web/static/` is the whole published page. Vanilla modules, no build step, relative paths only (a subfolder address must work).
- `chapters.js` lists the lessons. `chapters/*.html` holds them. A new lesson needs both, and a test checks it.
- `shell.js` is the family shell (theme, Settings, Help, search, toast). `saved.js` is the only file that touches localStorage.
- `icons.js` and `promptuary.css` are made or copied. Don't edit them by hand: change `tools/build-icons.mjs` or `../brand/tokens/promptuary.css`.
- `<try-code name="x" heading="…">` shows `snippets/x.py` and its recorded output. `<agency-demo>` is a live office and needs the backend.

## Writing

- Guides come before the story and never need it. Their examples use a small online bookshop, not dragons.
- The story stays simple: one agency, one process, three applicants. The logic in `agency/` may be complex.
- Every claim about a framework comes from its docs or from running it. When you check the guides against new versions, change `CHECKED` in `chapters.js`.

## Don't change

- Storage names `chapters-read` and `backend-address`: they hold people's progress.
- The health name `dragon-adoption-agency` in `web/server.py`: `./backend` looks for it.
- Temporal Activity and Workflow names in `agency/`: open cases use them.
