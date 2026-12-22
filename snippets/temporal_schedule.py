import asyncio
import uuid
from datetime import timedelta

from temporalio import workflow
from temporalio.client import (
    Client,
    Schedule,
    ScheduleActionStartWorkflow,
    ScheduleCalendarSpec,
    ScheduleOverlapPolicy,
    SchedulePolicy,
    ScheduleRange,
    ScheduleSpec,
)


@workflow.defn
class DailyReport:
    @workflow.run
    async def run(self) -> str:
        return "report sent"


async def main():
    client = await Client.connect("localhost:7233")
    name = f"daily-report-{uuid.uuid4().hex[:6]}"
    handle = await client.create_schedule(
        name,
        Schedule(
            action=ScheduleActionStartWorkflow(DailyReport.run, id=name, task_queue="reports"),
            spec=ScheduleSpec(
                calendars=[ScheduleCalendarSpec(hour=[ScheduleRange(7)], day_of_week=[ScheduleRange(1, 5)])],
                jitter=timedelta(minutes=1),
                time_zone_name="Europe/Paris",
            ),
            policy=SchedulePolicy(overlap=ScheduleOverlapPolicy.SKIP),  # never two at once
        ),
    )
    try:
        times = (await handle.describe()).info.next_action_times
        print("Next runs are planned:", len(times) > 0)
        print("Only on weekdays:", all(t.isoweekday() <= 5 for t in times))
    finally:
        await handle.delete()  # this is only an example, so clean up


if __name__ == "__main__":
    asyncio.run(main())
