# Promptuary AI Frameworks

A course on **Pydantic AI**, **LangChain**, **LangGraph** and **Temporal**. Part of the Learn section of [Promptuary](https://promptuary.in). Address: <https://ai-frameworks.promptuary.in>.

1. **The guides.** Six or seven lessons on each framework, one long page with every feature of each, five lessons on building an agent harness, how agents work, six common shapes, the same task written four ways, who does what when two or three work together, and a complete project. With drawings you can step through, charts with sliders, and short examples you can run.
2. **The story.** The Dragon Adoption Agency: one small office, built with each framework, then with two, three and all four. You open cases, play the boss, break things and cut the power. The office is a real process, and it is really stopped.

## Start

```bash
./start
```

This installs what is needed, starts Temporal if it is not running, and opens <http://localhost:8501>. You need [uv](https://docs.astral.sh/uv/), and either Docker or the [Temporal CLI](https://docs.temporal.io/cli).

No API key is needed: the AI model is a script, so everything is free and repeatable. To use a real model, install its provider package, set its API key, and run:

```bash
AGENCY_MODEL="anthropic:claude-sonnet-5-6" ./start
```

**Changes appear live.** Save a file in `web/`, `agency/` or `snippets/` and the open page updates by itself.

## Publish the page, run the backend yourself

The page works without a backend. Readers get every lesson, all the code, and the recorded output of each example. The live offices stay closed until they press **Connect**.

**Our copy.** Every push to `main` runs `.github/workflows/deploy.yml`. It checks the page in Chrome, then publishes only `web/static` to GitHub Pages. The Python code is never deployed.

**Publish your own.** Put the folder `web/static` on any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages, S3). There is no build command, and a subfolder address works too. After changing code or examples, run `./build-ui` first and commit the result. Temporal must be running, because it runs every example to record the output.

**Run a backend.**

```bash
./backend                                      # localhost:1997
./backend 2024                                 # another port
./backend --allow https://my-site.example      # let your published page use it
```

Then press **Connect** at the top of the page and enter `localhost:1997`. The page remembers the address and reconnects by itself.

- `--allow` is needed for a published page because the backend can start and kill processes on your computer. Pages on localhost are always allowed, all other sites are refused.
- The backend only listens on your own computer. Each visitor who wants live offices runs their own.
- Chrome may ask for permission to reach your local network. Safari does not let an https page call a localhost address, so use Chrome, Edge or Firefox for that.
- Each port keeps its own cases in `data/<port>`, so `./start` and `./backend` can run together.

## Lessons

The list and its order are in `web/static/chapters.js`. Each lesson is one HTML file in `web/static/chapters/`.

| Part | Lessons |
|---|---|
| Foundations | Start here, the four in plain words, how an agent works, six shapes of AI work, set up, official docs, all the words |
| Pydantic AI, LangChain, LangGraph | an introduction, four lessons, and one long page with every feature, each |
| Build a harness | what a harness is, files and sandboxes, helpers and memory, guardrails and approval, build your own |
| Temporal | an introduction, four lessons, a tour of its web page, and one long page with every feature |
| Compare and choose | the same task four ways, four comparisons explained, two together, three together, which ones do I need, build it yourself |
| The story | the office without a framework, then one, two, three and all four together |

## Where things are

```
agency/            the Python you are learning from
  domain.py        types and policy, no framework
  services.py      the outside world: inspections, phone, shipping
  solo/            one framework at a time
  pairs/ trios/    combinations
  all_four.py
  office.py        the process you keep killing (it is also the Temporal Worker)
snippets/          64 small examples, runnable from the page
deep/              the text of the four long pages, and the list of official docs pages
web/static/        the page: publish this folder
  scenes.js        the drawings, played by kit/diagram.js
  chart-list.js    the charts with sliders
  kit/             shared by the Promptuary courses
  vendor/          ECharts and anime.js, bundled
web/server.py      the backend
tools/             the long pages, icons, vendor bundles, and the browser check
tests/
```

Run one example by itself:

```bash
PYTHONPATH=. .venv/bin/python snippets/langgraph_interrupt.py
```

## Tests

Temporal must be running, or the tests that need it are skipped.

```bash
.venv/bin/python -m pytest -n 6 --dist worksteal
```

The tests run every office with every applicant, kill the process halfway through, check that nobody gets two dragons, and run every example.

The page is checked in real Chrome, without a backend: every lesson in light, dark and high contrast, at six widths, every step of every drawing, every slider, plus search, Settings and backup.

```bash
npm ci
npm run check
npm test && npm run lint
```

It needs Chrome and Node 24.
