import pytest
from fastapi.testclient import TestClient

from agents.planner_agent.store import PlannerStore
from backend.main import build_app


@pytest.fixture
def client():
    app = build_app()
    app.state.store = PlannerStore("sqlite://")
    with TestClient(app) as c:
        yield c


def sign_up(client, email="Ada@Example.com", password="correct horse", name="Ada"):
    return client.post("/accounts", json={"email": email, "password": password, "name": name})


def test_sign_up_and_login(client):
    r = sign_up(client)
    assert r.status_code == 201
    user = r.json()
    assert user["user_id"].startswith("u_") and user["email"] == "ada@example.com" and user["onboarded"] is False

    ok = client.post("/accounts/login", json={"email": " ADA@example.com ", "password": "correct horse"})
    assert ok.status_code == 200 and ok.json()["user_id"] == user["user_id"]
    assert client.post("/accounts/login", json={"email": "ada@example.com", "password": "wrong"}).status_code == 401
    assert client.post("/accounts/login", json={"email": "nobody@example.com", "password": "x"}).status_code == 401
    assert "password" not in ok.text


def test_sign_up_rejects_duplicates_and_bad_input(client):
    assert sign_up(client).status_code == 201
    assert sign_up(client, email="ada@example.com").status_code == 409
    assert sign_up(client, email="not-an-email").status_code == 422
    assert sign_up(client, email="b@example.com", password="short").status_code == 422


def test_empty_profile_then_save_and_sync_planner(client):
    uid = sign_up(client).json()["user_id"]
    empty = client.get(f"/shared/profiles/{uid}").json()
    assert empty["onboarded"] is False and empty["display_name"] == "Ada"

    profile = {
        **empty,
        "city": "Jyväskylä",
        "languages": ["en", "fi"],
        "studies": {"degree_level": "master", "programme": "Information Technology"},
        "availability": {"day_start": "08:30", "day_end": "21:00", "evening_after": "19:00", "daily_cap_min": 150},
        "onboarded": True,
    }
    assert client.put(f"/shared/profiles/{uid}", json=profile).status_code == 200
    saved = client.get(f"/shared/profiles/{uid}").json()
    assert saved["studies"]["degree_level"] == "master" and saved["onboarded"] is True

    # the Planner's own profile now has the same hours: the student entered them only once
    planner = client.get(f"/profiles/{uid}").json()
    assert planner["day_start"] == "08:30:00" and planner["daily_cap_min"] == 150

    login = client.post("/accounts/login", json={"email": "ada@example.com", "password": "correct horse"}).json()
    assert login["onboarded"] is True


def test_profile_path_and_body_must_match_and_unknown_fields_fail(client):
    uid = sign_up(client).json()["user_id"]
    body = client.get(f"/shared/profiles/{uid}").json()
    assert client.put("/shared/profiles/someone-else", json=body).status_code == 422
    assert client.put(f"/shared/profiles/{uid}", json={**body, "favourite_colour": "teal"}).status_code == 422
    assert client.put(f"/shared/profiles/{uid}", json={**body, "studies": {"degree_level": "phd"}}).status_code == 422


def test_planner_keeps_busy_blocks_when_hours_change(client):
    uid = sign_up(client).json()["user_id"]
    planner = {
        "user_id": uid,
        "busy_blocks": [{"title": "Lecture", "start": "2026-11-02T10:00:00", "end": "2026-11-02T12:00:00"}],
    }
    assert client.put(f"/profiles/{uid}", json=planner).status_code == 200
    profile = client.get(f"/shared/profiles/{uid}").json()
    hours = {**profile, "availability": {"daily_cap_min": 90}}
    assert client.put(f"/shared/profiles/{uid}", json=hours).status_code == 200
    after = client.get(f"/profiles/{uid}").json()
    assert after["daily_cap_min"] == 90 and len(after["busy_blocks"]) == 1


def test_service_token_is_enforced_when_set(monkeypatch):
    monkeypatch.setenv("SERVICE_TOKEN", "s3cret")
    app = build_app()
    app.state.store = PlannerStore("sqlite://")
    with TestClient(app) as c:
        assert c.get("/health").status_code == 200  # always open
        assert c.get("/demo/info").status_code == 401
        assert c.get("/demo/info", headers={"X-Service-Token": "wrong"}).status_code == 401
        assert c.get("/demo/info", headers={"X-Service-Token": "s3cret"}).status_code == 200


def test_hours_changed_on_the_about_you_page_show_up_in_settings(client):
    uid = sign_up(client).json()["user_id"]
    body = client.get(f"/shared/profiles/{uid}").json()
    assert client.put(f"/shared/profiles/{uid}", json={**body, "onboarded": True}).status_code == 200

    planner = client.get(f"/profiles/{uid}").json()
    edited = {**planner, "day_start": "07:15:00", "daily_cap_min": 240, "free_weekdays": [5, 6]}
    assert client.put(f"/profiles/{uid}", json=edited).status_code == 200

    seen = client.get(f"/shared/profiles/{uid}").json()["availability"]
    assert seen["day_start"] == "07:15:00" and seen["daily_cap_min"] == 240 and seen["free_weekdays"] == [5, 6]
