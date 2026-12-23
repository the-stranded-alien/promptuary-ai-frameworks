"""Turns deep/*.md into the four long reference lessons, and checks them against the official docs.

    .venv/bin/python tools/build-deep.py            # write web/static/chapters/*-deep.html
    .venv/bin/python tools/build-deep.py --check    # only say whether they are up to date

The text is a small part of Markdown. What is special:
    [words](core-concepts/agent)   a link to an official page, by its address after the site's own part
    Docs: key, key                 the line of official links that ends a section
    @index                         every official page of that framework, grouped
A line that starts with "<" is HTML and is left alone. deep/docs.tsv lists the official pages
(which lesson, address, title). A link to a page that is not in it stops the build.
"""

import html
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
DEEP, OUT = ROOT / "deep", ROOT / "web/static/chapters"
SITES = {
    "pydantic": "https://pydantic.dev/docs/ai/",
    "langchain": "https://docs.langchain.com/oss/python/",
    "langgraph": "https://docs.langchain.com/oss/python/",
    "temporal": "https://docs.temporal.io/",
}
DOCS = [line.split("\t") for line in (DEEP / "docs.tsv").read_text().splitlines()]
esc = html.escape


def pages(name: str) -> dict[str, str]:
    """Address -> title, for every official page on the same site as this lesson."""
    return {key: title for page, key, title in DOCS if SITES[page] == SITES[name]}


def link(name: str, key: str, words: str = "") -> str:
    if "://" in key or key.startswith("#"):
        return f'<a href="{esc(key)}">{words}</a>'
    address = key.split("#")[0]
    if address not in pages(name):
        raise SystemExit(f"{name}: no official page called {key!r}")
    return f'<a href="{SITES[name]}{"" if key == "." else esc(key)}">{words or esc(pages(name)[address])}</a>'


def inline(name: str, text: str) -> str:
    codes: list[str] = []
    text = re.sub(r"`([^`]+)`", lambda m: codes.append(esc(m[1], quote=False)) or f"\0{len(codes) - 1}\0", text)
    text = esc(text, quote=False)
    text = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", lambda m: link(name, html.unescape(m[2]), m[1]), text)
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    return re.sub(r"\0(\d+)\0", lambda m: f"<code>{codes[int(m[1])]}</code>", text)


def index(name: str) -> str:
    """Every official page of this framework, in groups that open."""
    groups: dict[str, list[str]] = {}
    for page, key, _ in DOCS:
        if page == name:
            parts = key.split("/")
            depth = 2 if parts[0] in ("develop", "production-deployment", "ai", "langchain") and len(parts) > 2 else 1
            groups.setdefault(" / ".join(parts[:depth]) if len(parts) > 1 else "", []).append(key)
    small = [g for g, keys in groups.items() if g and len(keys) < 3]
    for g in small:
        groups.setdefault("", []).extend(groups.pop(g))
    out = []
    for g, keys in sorted(groups.items(), key=lambda x: (x[0] == "", x[0])):
        items = "".join(f"<li>{link(name, key)}</li>" for key in keys)
        label = (g or "Other pages").replace("-", " ")
        out.append(f'<details class="docs-map"><summary>{esc(label[0].upper() + label[1:])} <small>{len(keys)} pages</small></summary><ul class="links">{items}</ul></details>')
    return "\n".join(out)


def table(name: str, rows: list[str]) -> str:
    cells = [[inline(name, c.strip()) for c in re.split(r"(?<!\\)\|", r.strip().strip("|"))] for r in rows if not re.fullmatch(r"[|\s:-]+", r)]
    cells = [[c.replace("\\|", "|") for c in row] for row in cells]
    if len({len(r) for r in cells}) != 1:
        raise SystemExit(f"{name}: a table has rows of different lengths, near {rows[0]!r}: {[r[0] for r in cells if len(r) != len(cells[0])]}")
    head = "".join(f"<th>{c}</th>" if c else "<td></td>" for c in cells[0])  # an empty heading would puzzle a screen reader
    body = "\n".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in cells[1:])
    return f'<div class="table"><table><thead><tr>{head}</tr></thead><tbody>\n{body}\n</tbody></table></div>'


def build(name: str) -> str:
    lines, out, i = (DEEP / f"{name}.md").read_text().split("\n"), [], 0

    def take(test) -> list[str]:
        nonlocal i
        start = i
        while i < len(lines) and test(lines[i]):
            i += 1
        return lines[start:i]

    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
        elif line.startswith("```"):
            i += 1
            code = "\n".join(take(lambda x: not x.startswith("```")))
            i += 1
            out.append(f"<pre data-{line[3:] or 'text'}>{esc(code, quote=False)}</pre>")
        elif m := re.match(r"(#{1,4}) (.+)", line):
            out.append(f"<h{len(m[1])}>{inline(name, m[2])}</h{len(m[1])}>")
            i += 1
        elif line.startswith("> "):
            out.append(f'<p class="lead">{inline(name, line[2:])}</p>')
            i += 1
        elif line.startswith("|"):
            out.append(table(name, take(lambda x: x.startswith("|"))))
        elif line.startswith("- "):
            out.append("<ul>" + "".join(f"<li>{inline(name, x[2:])}</li>" for x in take(lambda x: x.startswith("- "))) + "</ul>")
        elif re.match(r"\d+\. ", line):
            items = take(lambda x: re.match(r"\d+\. ", x))
            out.append("<ol>" + "".join(f"<li>{inline(name, x.split('. ', 1)[1])}</li>" for x in items) + "</ol>")
        elif line.startswith("Docs: "):
            out.append('<p class="docs">Official docs: ' + ", ".join(link(name, k.strip()) for k in line[6:].split(",")) + "</p>")
            i += 1
        elif line == "@index":
            out.append(index(name))
            i += 1
        elif line.startswith("<"):
            out.extend(take(lambda x: x.strip() != ""))
        else:
            out.append(f"<p>{inline(name, ' '.join(take(lambda x: x.strip() and not re.match(r'[|<#>`]|- |Docs: ', x) or x.startswith('`') and not x.startswith('```'))))}</p>")
    return "\n".join(out) + "\n"


def main() -> None:
    old = []
    for name in SITES:
        if not (DEEP / f"{name}.md").exists():
            continue
        text, path = build(name), OUT / f"{name}-deep.html"
        if not path.exists() or path.read_text() != text:
            old.append(path.name)
            if "--check" not in sys.argv:
                path.write_text(text)
        words = len(re.sub(r"<[^>]+>", " ", text.split('<details class="docs-map">')[0]).split())
        linked = {k for p, k, _ in DOCS if p == name and f'href="{SITES[name]}{"" if k == "." else esc(k)}"' in text.split('<details class="docs-map">')[0]}
        total = sum(p == name for p, *_ in DOCS)
        print(f"{name}: {words:,} words, {len(linked)} of {total} official pages explained in the text, the rest only in the list")
        if "--missing" in sys.argv:
            print("\n".join(f"  {k}\t{t}" for p, k, t in DOCS if p == name and k not in linked))
    if old and "--check" in sys.argv:
        raise SystemExit(f"Out of date: {', '.join(old)}. Run .venv/bin/python tools/build-deep.py")


if __name__ == "__main__":
    main()
