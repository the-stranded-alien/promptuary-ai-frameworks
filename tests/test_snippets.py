"""Every example on the page has to run."""

import asyncio
import os
import subprocess
import sys
from functools import cache
from pathlib import Path

import pytest
from helpers import temporal_client

ROOT = Path(__file__).resolve().parent.parent


@cache
def temporal_runs() -> bool:
    return asyncio.run(temporal_client()) is not None


@pytest.mark.parametrize("path", sorted((ROOT / "snippets").glob("*.py")), ids=lambda p: p.stem)
def test_snippet(path):
    if "localhost:7233" in path.read_text() and not temporal_runs():
        pytest.skip("Temporal is not running")
    env = {**os.environ, "PYTHONPATH": str(ROOT)}
    done = subprocess.run([sys.executable, str(path)], capture_output=True, text=True, env=env, timeout=60, cwd=ROOT)
    assert done.returncode == 0, done.stderr[-1500:]
    assert done.stdout.strip()
