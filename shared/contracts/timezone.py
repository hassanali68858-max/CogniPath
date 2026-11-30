"""All agents share one clock: naive local time in Europe/Helsinki.

Agents may send times with a time zone (ISO 8601 with an offset, or UTC "Z").
They are converted to Helsinki local time and the zone is dropped, so the Planner
never mixes naive and zone-aware times.
"""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

LOCAL_TZ = ZoneInfo("Europe/Helsinki")


def to_local_naive(value: datetime) -> datetime:
    if isinstance(value, datetime) and value.tzinfo is not None:
        return value.astimezone(LOCAL_TZ).replace(tzinfo=None)
    return value
