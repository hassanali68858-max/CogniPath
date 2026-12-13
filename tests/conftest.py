import pytest

from agents.planner_agent.clock import NOW_ENV


@pytest.fixture(autouse=True)
def _pinned_planner_clock(monkeypatch):
    # The fixtures and the demo data are dated from 2 Nov 2026, so the Planner's "now" is pinned there.
    monkeypatch.setenv(NOW_ENV, "2026-11-02T00:00")
