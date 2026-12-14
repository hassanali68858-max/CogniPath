
import os
from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi import APIRouter

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])

CAREER_API_URL = os.environ.get("CAREER_URL", "http://127.0.0.1:8001")
EVENT_API_URL = os.environ.get("EVENT_URL", "http://127.0.0.1:8002")


def event_headers(user_id: str) -> dict[str, str]:
    """The Event Agent accepts the shared service token + the student id (see agents/event_agent/api.py)."""
    return {"X-Service-Token": os.environ.get("SERVICE_TOKEN", ""), "X-User-Id": user_id}


async def fetch_agent_data(
    client: httpx.AsyncClient,
    url: str,
    headers: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Fetch data from an agent without failing the whole dashboard."""
    try:
        response = await client.get(url, headers=headers, timeout=10.0)
        response.raise_for_status()
        return {
            "status": "ready",
            "data": response.json(),
        }
    except httpx.HTTPStatusError as exc:
        return {
            "status": "unavailable",
            "data": None,
            "error": f"Agent returned HTTP {exc.response.status_code}",
        }
    except (httpx.RequestError, ValueError):
        return {
            "status": "unavailable",
            "data": None,
            "error": "Agent is currently unavailable",
        }


@router.get("/summary/{user_id}")
async def get_dashboard_summary(user_id: str):
    """Collect summary information from the CogniPath agents."""

    async with httpx.AsyncClient() as client:
        career_matches = await fetch_agent_data(
            client,
            f"{CAREER_API_URL}/matches/{user_id}",
        )

        career_tracker = await fetch_agent_data(
            client,
            f"{CAREER_API_URL}/tracker/{user_id}",
        )

        event_data = await fetch_agent_data(
            client,
            f"{EVENT_API_URL}/events",
            event_headers(user_id),
        )

    return {
        "user_id": user_id,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "career": {
            "status": (
                "ready"
                if career_matches["status"] == "ready"
                and career_tracker["status"] == "ready"
                else "unavailable"
            ),
            "matches": career_matches["data"],
            "tracker": career_tracker["data"],
        },
        "event": {
            "status": event_data["status"],
            "data": event_data["data"],
        },
    }
