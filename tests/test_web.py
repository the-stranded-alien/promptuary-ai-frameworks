"""The website: chapters, links between them, and its guard against other sites."""

import json
import re
import subprocess
import sys

import pytest
from fastapi.testclient import TestClient

from agency.registry import ARCHITECTURES
from web import server

CHAPTERS = sorted((server.STATIC / "chapters").glob("*.html"))
client = TestClient(server.app)  # no "with": the tests must not open an office


def test_every_page_is_in_the_menu_and_every_link_works():
    menu = re.findall(r'\["([a-z-]+)", "', (server.STATIC / "chapters.js").read_text())
    names = {p.stem for p in CHAPTERS}
    assert len(menu) == len(set(menu)), "a page is listed twice"
    assert set(menu) == names
    links = set(re.findall(r'href="#([a-z-]+)', " ".join(p.read_text() for p in CHAPTERS)))
    assert links <= names, "a page links to one that does not exist"


def test_the_guides_come_before_the_story_and_do_not_need_it():
    menu = re.findall(r'\["([a-z-]+)", "', (server.STATIC / "chapters.js").read_text())
    for name in menu[: menu.index("story")]:
        if name in ("welcome", "paths", "map", "choose", "setup"):
            continue  # these point ahead to the story
        assert not re.search("dragon|Greta|Milo", (server.STATIC / "chapters" / f"{name}.html").read_text()), name


@pytest.mark.parametrize("path", CHAPTERS, ids=lambda p: p.stem)
def test_chapter_uses_things_that_exist(path):
    html = path.read_text()
    for name in re.findall(r'<try-code name="([^"]+)"', html):
        assert (server.SNIPPETS / f"{name}.py").exists(), name
    for ids in re.findall(r'<agency-demo archs?="([^"]+)"', html):
        assert set(ids.split()) <= set(ARCHITECTURES)
    for quiz in re.findall(r"<quick-check>.*?</quick-check>", html, re.DOTALL):
        assert quiz.count("<li right>") == 1


def test_every_drawing_and_chart_exists_and_is_used():
    html = " ".join(p.read_text() for p in CHAPTERS)
    for tag, file, pattern in (
        ("step-diagram", "scenes.js", r'^  "?([a-z-]+)"?: \{$'),
        ("live-chart", "chart-list.js", r"^  ([a-z]+): \{$"),
    ):
        used = set(re.findall(rf'<{tag} name="([^"]+)" heading="[^"]+">', html))
        assert html.count(f"<{tag} ") == len(re.findall(rf'<{tag} name="[^"]+" heading="[^"]+">', html))
        assert used == set(re.findall(pattern, (server.STATIC / file).read_text(), re.MULTILINE))


def test_the_long_pages_are_up_to_date():
    done = subprocess.run([sys.executable, "tools/build-deep.py", "--check"], capture_output=True, text=True, cwd=server.STATIC.parent.parent)
    assert done.returncode == 0, done.stdout + done.stderr


def test_the_long_pages_link_to_every_official_page():
    pages = [line.split("\t") for line in (server.STATIC.parent.parent / "deep/docs.tsv").read_text().splitlines()]
    for name in ("pydantic", "langchain", "langgraph", "temporal"):
        html = (server.STATIC / "chapters" / f"{name}-deep.html").read_text()
        listed = "".join(re.findall(r'<details class="docs-map">.*?</details>', html, re.DOTALL))
        assert listed.count("<li>") == sum(page == name for page, *_ in pages), name


def test_every_snippet_is_shown_somewhere():
    html = " ".join(p.read_text() for p in CHAPTERS)
    unused = [p.stem for p in server.SNIPPETS.glob("*.py") if f'name="{p.stem}"' not in html]
    assert not unused


def test_other_websites_are_refused():
    assert client.post("/api/office/off", json={}, headers={"origin": "https://evil.example"}).status_code == 403
    assert client.get("/api/health", headers={"host": "evil.example"}).status_code == 403


@pytest.mark.parametrize("name", ["..%2Fpyproject", "nope", "A"])
def test_only_real_snippets_run(name):
    assert client.post(f"/api/snippets/{name}/run").status_code in (404, 405, 422)


def test_origins(monkeypatch):
    monkeypatch.setenv("AGENCY_ALLOW", " https://dragons.example")

    def ask(origin):
        return client.options("/api/cases", headers={"origin": origin})

    for origin in ("http://localhost:4173", "http://127.0.0.1:3000", "https://dragons.example"):
        assert ask(origin).status_code == 204
        assert ask(origin).headers["access-control-allow-origin"] == origin
    for origin in ("https://evil.example", "https://dragons.example.evil.example", "http://localhost.evil.example", "null"):
        assert ask(origin).status_code == 403
        assert "access-control-allow-origin" not in ask(origin).headers


def test_the_published_content_is_up_to_date():
    """If this fails, run ./build-ui."""
    course = json.loads((server.STATIC / "data" / "course.json").read_text())
    snippets = json.loads((server.STATIC / "data" / "snippets.json").read_text())
    assert course == json.loads(json.dumps(server.course()))
    assert {n: s["source"] for n, s in snippets.items()} == {n: s["source"] for n, s in server.snippets().items()}
    assert all(s["output"] for s in snippets.values())


def test_the_page_can_live_in_a_subfolder():
    for path in [server.STATIC / "index.html", server.STATIC / "style.css", *server.STATIC.glob("*.js"), *CHAPTERS]:
        assert not re.search(r"""(?:src|href)="/|from "/|fetch\([`"']/|url\(/""", path.read_text()), path.name


@pytest.mark.parametrize("args", [["--allow", "nonsense"], ["--allow"], ["--what"]])
def test_backend_command_refuses_bad_options(args):
    done = subprocess.run([server.ROOT / "backend", *args], capture_output=True, text=True, timeout=10, check=False)
    assert done.returncode == 1 and done.stderr


def test_every_lesson_has_an_address():
    client = TestClient(server.app, base_url="http://localhost")
    assert "<h1>" in client.get("/choose/").text
    assert client.get("/no-such-lesson/").status_code == 404
