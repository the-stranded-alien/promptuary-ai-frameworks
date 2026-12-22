# Dragon Adoption Agency

An interactive course on **Pydantic AI**, **LangChain**, **LangGraph** and **Temporal**: each one alone, in pairs, in threes, and all four together.

You run an agency that lets people adopt dragons. Every chapter has a working office. You open cases, play the boss, break things, and cut the power. The office is a real process and it is really killed.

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

The page works without a backend. Readers get every chapter, all the code, and the recorded output of each example. The top bar says **No backend connected**, and the live offices stay closed.

**Publish it.** Put the folder `web/static` on any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages, S3). There is no build command, and a subfolder address works too. After changing code or examples, run `./build-ui` first and commit the result. Temporal must be running, because it runs every example to record the output.

**Run a backend.**

```bash
./backend                                      # localhost:1997
./backend 2024                                 # another port
./backend --allow https://my-site.example      # let your published page use it
```

Then click **No backend connected** in the page and enter `localhost:1997`. The page remembers the address and reconnects by itself.

- `--allow` is needed for a published page because the backend can start and kill processes on your computer. Pages on localhost are always allowed, all other sites are refused.
- The backend only listens on your own computer. Each visitor who wants live offices runs their own.
- Chrome may ask for permission to reach your local network. Safari does not let an https page call a localhost address, so use Chrome, Edge or Firefox for that.
- Each port keeps its own cases in `data/<port>`, so `./start` and `./backend` can run together.

## Chapters

| | |
|---|---|
| 0 | The first day: what goes wrong without a framework |
| 1 to 4 | Pydantic AI, LangChain, LangGraph, Temporal |
| 5 to 10 | All six pairs |
| 11 to 14 | All four groups of three |
| 15 | All four together |
| 16 | Which ones do I need? |
| 17 | Final shift: every office, every fault |

## Where things are

```
agency/            the Python you are learning from
  domain.py        types and policy, no framework
  services.py      the outside world: inspections, phone, shipping
  solo/            one framework at a time
  pairs/ trios/    combinations
  all_four.py
  office.py        the process you keep killing (it is also the Temporal Worker)
snippets/          23 small examples, runnable from the page
web/static/        the page: publish this folder
web/server.py      the backend
tests/
```

Run one example by itself:

```bash
PYTHONPATH=. .venv/bin/python snippets/langgraph_interrupt.py
```

## Tests

Temporal must be running.

```bash
.venv/bin/python -m pytest -n 6
```

The tests run every office with every applicant, kill the process halfway through, check that nobody gets two dragons, and run every example.
