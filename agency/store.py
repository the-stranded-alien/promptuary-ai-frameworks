"""The demo's own notebook: what happened, how many dragons shipped, what the boss said.

This is stage equipment, not part of the lesson. It lives in SQLite because the web page
and the office are separate processes, and because it has to survive when the office is killed.
"""

import json
import os
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

DATA = Path(os.environ.get("AGENCY_DATA", Path(__file__).resolve().parent.parent / "data"))
DB = DATA / "agency.sqlite"
CHECKPOINTS = DATA / "checkpoints.sqlite"

SCHEMA = """
create table if not exists cases (
    id text primary key, arch text, body text, status text, decision integer,
    outcome text, error text, created real);
create table if not exists trace (
    id integer primary key autoincrement, case_id text, at real, pid integer,
    layer text, kind text, stage text, title text, key text, data text);
create index if not exists trace_case on trace (case_id, id);
create table if not exists shipments (
    id integer primary key autoincrement, case_id text, key text unique, at real, pid integer);
create table if not exists fired (case_id text, fault text, primary key (case_id, fault));
create table if not exists jobs (
    id integer primary key autoincrement, case_id text, action text, data text, taken integer default 0);
"""


@contextmanager
def db():
    DATA.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB, timeout=10, isolation_level=None)
    con.row_factory = sqlite3.Row
    try:
        yield con
    finally:
        con.close()


def setup() -> None:
    with db() as con:
        con.execute("pragma journal_mode=wal")
        con.executescript(SCHEMA)
    # Do this before two processes open the checkpoint file at once, or one gets "database is locked".
    con = sqlite3.connect(CHECKPOINTS, timeout=10)
    con.execute("pragma journal_mode=wal")
    con.close()


# --- cases ---------------------------------------------------------------------------------


def create_case(case_id: str, arch: str, body: dict) -> None:
    with db() as con:
        con.execute(
            "insert into cases (id, arch, body, status, created) values (?,?,?,?,?)",
            (case_id, arch, json.dumps(body), "working", time.time()),
        )


def get_case(case_id: str) -> dict | None:
    with db() as con:
        row = con.execute("select * from cases where id=?", (case_id,)).fetchone()
    if row is None:
        return None
    out = dict(row)
    out["body"] = json.loads(out["body"])
    out["outcome"] = json.loads(out["outcome"]) if out["outcome"] else None
    return out


def update_case(case_id: str, **fields) -> None:
    if isinstance(fields.get("outcome"), dict):
        fields["outcome"] = json.dumps(fields["outcome"])
    sets = ", ".join(f"{name}=?" for name in fields)
    with db() as con:
        con.execute(f"update cases set {sets} where id=?", (*fields.values(), case_id))


def cases_with_status(*statuses: str) -> list[dict]:
    marks = ",".join("?" * len(statuses))
    with db() as con:
        rows = con.execute(f"select id, arch, status from cases where status in ({marks})", statuses)
        return [dict(r) for r in rows]


# --- trace ---------------------------------------------------------------------------------


def trace(case_id: str, layer: str, kind: str, title: str, *, stage="", key="", **data) -> None:
    with db() as con:
        con.execute(
            "insert into trace (case_id, at, pid, layer, kind, stage, title, key, data)"
            " values (?,?,?,?,?,?,?,?,?)",
            (case_id, time.time(), os.getpid(), layer, kind, stage, title, key,
             json.dumps(data, default=str)),
        )


def read_trace(case_id: str, after: int = 0) -> list[dict]:
    with db() as con:
        rows = con.execute(
            "select * from trace where case_id=? and id>? order by id", (case_id, after)
        ).fetchall()
    return [{**dict(r), "data": json.loads(r["data"])} for r in rows]


# --- shipping ledger and one-time faults ---------------------------------------------------


def ship(case_id: str, key: str) -> bool:
    """Record a shipment. The key is unique, so using the same key twice ships only once."""
    with db() as con:
        done = con.execute(
            "insert or ignore into shipments (case_id, key, at, pid) values (?,?,?,?)",
            (case_id, key, time.time(), os.getpid()),
        )
        return done.rowcount == 1


def shipments(case_id: str) -> list[dict]:
    with db() as con:
        rows = con.execute("select * from shipments where case_id=? order by id", (case_id,))
        return [dict(r) for r in rows]


def fire_once(case_id: str, fault: str) -> bool:
    """True the first time only, even across processes, so an injected fault happens once."""
    with db() as con:
        done = con.execute("insert or ignore into fired values (?,?)", (case_id, fault))
        return done.rowcount == 1


# --- jobs for the office -------------------------------------------------------------------


def add_job(case_id: str, action: str, **data) -> None:
    with db() as con:
        con.execute(
            "insert into jobs (case_id, action, data) values (?,?,?)",
            (case_id, action, json.dumps(data)),
        )


def take_job() -> dict | None:
    with db() as con:
        row = con.execute(
            "update jobs set taken=1 where id=(select min(id) from jobs where taken=0) returning *"
        ).fetchone()
    return {**dict(row), "data": json.loads(row["data"])} if row else None


def drop_waiting_jobs() -> None:
    with db() as con:
        con.execute("update jobs set taken=1 where taken=0")
