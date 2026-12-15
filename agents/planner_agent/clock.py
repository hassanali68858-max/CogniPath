"""The Planner's "now": local Helsinki time, naive like every time in the shared contract.

Plans never place anything before now, and proposals whose time has passed expire.

Set PLANNER_NOW (for example 2026-11-02T08:00) to pin the clock: for demos with fixed dates,
and in the test suite. Leave it unset everywhere else.
"""

from __future__ import annotations

import os
from datetime import datetime

from shared.contracts import ActivityProposal
from shared.contracts.timezone import LOCAL_TZ, to_local_naive

NOW_ENV = "PLANNER_NOW"


def now() -> datetime:
    pinned = os.environ.get(NOW_ENV)
    if pinned:
        return to_local_naive(datetime.fromisoformat(pinned))
    return datetime.now(LOCAL_TZ).replace(tzinfo=None)


def is_expired(proposal: ActivityProposal, at: datetime) -> bool:
    """True when the proposal can no longer be done: the event is over, or the deadline day has passed."""
    if proposal.fixed_time is not None:
        return proposal.fixed_time.end <= at
    assert proposal.window is not None
    return proposal.window.deadline < at.date()
