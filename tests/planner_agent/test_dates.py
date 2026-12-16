"""Plans start from today, nothing is placed before now, and past proposals expire."""

from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient

from agents.planner_agent.api import create_app
from agents.planner_agent.clock import is_expired, now
from agents.planner_agent.store import ProposalStatus

from .conftest import START

# Thursday 5 Nov 2026, 14:00: the career fair (4 Nov) is over, the AI meetup (5 Nov 18:00) is still ahead,
# the algorithms exercise is due 6 Nov
NOW = datetime(2026, 11, 5, 14, 0)


@pytest.fixture
def client(store):
    with TestClient(create_app(store, clock=lambda: NOW)) as c:
        yield c


def _by_id(proposals):
    return {p.proposal_id: p for p in proposals}


def _setup(client, proposals, profile):
    client.put(f"/profiles/{profile.user_id}", json=profile.model_dump(mode="json"))
    return client.post("/proposals", json=[p.model_dump(mode="json") for p in proposals]).json()


def test_is_expired(proposals):
    p = _by_id(proposals)
    assert is_expired(p["evt-career-fair"], NOW)  # ended 4 Nov 15:00
    assert not is_expired(p["evt-ai-meetup"], NOW)  # starts later today
    assert is_expired(p["evt-ai-meetup"], datetime(2026, 11, 5, 20, 0))  # ends exactly now
    assert not is_expired(p["tut-algo-ex5"], NOW)  # due 6 Nov
    assert not is_expired(p["tut-algo-ex5"], datetime(2026, 11, 6, 23, 59))  # the deadline day itself counts
    assert is_expired(p["tut-algo-ex5"], datetime(2026, 11, 7, 0, 0))


def test_clock_can_be_pinned(monkeypatch):
    monkeypatch.setenv("PLANNER_NOW", "2026-11-05T14:00")
    assert now() == NOW
    monkeypatch.setenv("PLANNER_NOW", "2026-11-05T12:00:00+00:00")  # a time zone is converted to Helsinki
    assert now() == NOW


def test_past_proposals_are_not_stored(client, proposals, profile):
    r = _setup(client, proposals, profile)
    assert {"evt-career-fair", "car-career-fair"} <= set(r["expired"])
    assert r["stored"] == len(proposals) - len(r["expired"])
    active = {p["proposal_id"] for p in client.get("/proposals", params={"user_id": profile.user_id}).json()}
    assert "evt-career-fair" not in active and "evt-ai-meetup" in active


def test_stored_proposals_expire_when_their_time_passes(store, proposals, profile):
    # stored on Monday, looked at again on Thursday afternoon
    with TestClient(create_app(store, clock=lambda: datetime(2026, 11, 2, 8, 0))) as monday:
        assert _setup(monday, proposals, profile)["expired"] == []
    with TestClient(create_app(store, clock=lambda: NOW)) as thursday:
        active = {p["proposal_id"] for p in thursday.get("/proposals", params={"user_id": profile.user_id}).json()}
        expired = thursday.get("/proposals", params={"user_id": profile.user_id, "status": "expired"}).json()
    assert "evt-career-fair" in {p["proposal_id"] for p in expired}
    assert "evt-career-fair" not in active and "evt-ai-meetup" in active
    assert store.proposal_status(profile.user_id, "evt-career-fair") == ProposalStatus.EXPIRED


def test_an_expired_proposal_sent_again_with_a_new_time_is_active(client, store, proposals, profile):
    fair = _by_id(proposals)["evt-career-fair"]
    _setup(client, [fair], profile)
    store.upsert_proposals([fair])  # stored directly, as an old row would be
    store.expire_proposals(NOW, profile.user_id)
    new_time = {"start": datetime(2026, 11, 12, 12), "end": datetime(2026, 11, 12, 15)}
    moved = fair.model_copy(update={"fixed_time": fair.fixed_time.model_copy(update=new_time)})
    assert client.post("/proposals", json=[moved.model_dump(mode="json")]).json() == {"stored": 1, "expired": []}
    assert store.proposal_status(profile.user_id, "evt-career-fair") == ProposalStatus.ACTIVE


def test_a_plan_starts_today_and_nothing_is_placed_before_now(client, proposals, profile):
    _setup(client, proposals, profile)
    plans = client.post(
        "/planner/runs", json={"user_id": profile.user_id, "horizon_start": START.isoformat(), "modes": ["balanced"]}
    ).json()
    plan = plans[0]
    assert plan["horizon_start"].startswith("2026-11-05")  # asked for 2 Nov, a past day
    assert plan["items"]
    assert all(datetime.fromisoformat(s["start"]) >= NOW for i in plan["items"] for s in i["sessions"])
    planned = {i["proposal_id"] for i in plan["items"]}
    assert "evt-career-fair" not in planned


def test_a_future_start_is_kept(client, proposals, profile):
    _setup(client, proposals, profile)
    plan = client.post(
        "/planner/runs", json={"user_id": profile.user_id, "horizon_start": "2026-11-09", "modes": ["balanced"]}
    ).json()[0]
    assert plan["horizon_start"].startswith("2026-11-09")
    assert date.fromisoformat(plan["horizon_start"][:10]) > NOW.date()
