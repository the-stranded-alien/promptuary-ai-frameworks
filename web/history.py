"""Turns Temporal's Event History into something a page can show, without hiding what it is."""

import json

from google.protobuf.json_format import MessageToDict
from temporalio.api.enums.v1 import EventType, PendingActivityState
from temporalio.client import Client

SKIP = {"WORKFLOW_TASK_SCHEDULED", "WORKFLOW_TASK_STARTED", "WORKFLOW_TASK_COMPLETED"}


async def read_history(client: Client, workflow_id: str) -> dict:
    handle = client.get_workflow_handle(workflow_id)
    info = await handle.describe()
    events, names, result, failure = [], {}, None, None

    async for event in handle.fetch_history_events():
        kind = EventType.Name(event.event_type).removeprefix("EVENT_TYPE_")
        field = event.WhichOneof("attributes")
        details = getattr(event, field)
        name = ""
        if kind == "ACTIVITY_TASK_SCHEDULED":
            name = names[event.event_id] = details.activity_type.name
        elif kind.startswith("ACTIVITY_TASK"):
            name = names.get(details.scheduled_event_id, "")
        elif kind == "WORKFLOW_EXECUTION_SIGNALED":
            name = details.signal_name
        elif kind == "WORKFLOW_EXECUTION_STARTED":
            name = details.workflow_type.name
        elif kind == "TIMER_STARTED":
            name = f"{details.start_to_fire_timeout.ToSeconds()} seconds"
        elif kind == "WORKFLOW_EXECUTION_COMPLETED":
            result = _payload(details.result)
        elif kind == "WORKFLOW_EXECUTION_FAILED":
            failure = details.failure.cause.message or details.failure.message
        events.append(
            {
                "id": event.event_id,
                "type": kind,
                "name": name,
                "at": event.event_time.ToMilliseconds() / 1000,
                "quiet": kind in SKIP,
                "attempt": getattr(details, "attempt", 0) if kind == "ACTIVITY_TASK_STARTED" else 0,
                "data": _payload(getattr(details, "result", None)) or _payload(getattr(details, "input", None)),
            }
        )

    pending = [
        {
            "name": p.activity_type.name,
            "attempt": p.attempt,
            "state": PendingActivityState.Name(p.state).removeprefix("PENDING_ACTIVITY_STATE_"),
            "failure": MessageToDict(p.last_failure).get("message") if p.HasField("last_failure") else None,
        }
        for p in info.raw_description.pending_activities
    ]
    return {
        "status": info.status.name if info.status else "RUNNING",
        "events": events,
        "pending": pending,
        "result": result,
        "failure": failure,
    }


def _payload(payloads):
    if payloads is None or not getattr(payloads, "payloads", None):
        return None
    try:
        return json.loads(payloads.payloads[0].data)
    except (ValueError, UnicodeDecodeError):
        return None
