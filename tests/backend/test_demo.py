from datetime import date

import pytest
from fastapi.testclient import TestClient

from agents.planner_agent.store import PlannerStore
from backend.main import build_app
from backend.tutor import tutor_today

TUTOR_DAY = date(2026, 11, 2)  # the Tutor's proposal count below is for this day


@pytest.fixture
def client():
    app = build_app()
    app.state.store = PlannerStore("sqlite://")
    app.dependency_overrides[tutor_today] = lambda: TUTOR_DAY
    with TestClient(app) as c:
        yield c


def test_seed_plan_and_reset(client):
    info = client.get("/demo/info").json()
    r = client.post("/demo/seed")
    # 13 mock Event/Career + 21 from the real Tutor Agent + 9 from the real Career Agent
    assert r.status_code == 200 and r.json()["proposals"] == 43

    r = client.post(
        "/planner/runs",
        json={"user_id": info["user_id"], "horizon_start": info["horizon_start"], "modes": ["balanced"]},
    )
    assert r.status_code == 200 and r.json()[0]["items"]

    assert client.post(f"/demo/reset/{info['user_id']}").status_code == 200
    assert client.get(f"/profiles/{info['user_id']}").status_code == 404
    assert client.get("/proposals", params={"user_id": info["user_id"]}).json() == []


def test_seeded_tutor_proposals_are_never_already_past(client):
    client.post("/demo/seed")
    later = date(2026, 12, 23)  # after the 22 Dec summer school deadline
    client.app.dependency_overrides[tutor_today] = lambda: later
    client.post("/demo/seed")

    stored = client.get("/proposals", params={"user_id": "student001"}).json()
    tutor = [p for p in stored if p["source_agent"] == "tutor"]
    assert tutor
    for p in tutor:
        start = p["window"]["earliest"] if p.get("window") else p["fixed_time"]["start"]
        assert date.fromisoformat(start[:10]) >= later, p["proposal_id"]
    assert not any("Knowledge Graphs" in p["title"] for p in tutor)


def test_cors_allows_the_frontend(client):
    r = client.options("/health", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:3000"
