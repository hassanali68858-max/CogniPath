"""Read the shared student profile from the team backend (port 8000).

The student fills it once at onboarding or in Settings. Career uses it to pre-fill
its own "Job preferences" form, so the student does not type the same things again.
Skills are NOT taken from here: Career reads skills only from the CV.
"""
import os
import sys
from pathlib import Path

import requests
from db import latest_cv_facts
from dotenv import load_dotenv

# Read settings from agents/career_agent/.env
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

# The shared profile lives in the same backend as the Planner
BACKEND_URL = os.getenv("PLANNER_URL", "http://127.0.0.1:8000")
# Only needed when the backend sets SERVICE_TOKEN (empty = local demo)
SERVICE_TOKEN = os.getenv("SERVICE_TOKEN", "")

# Degree level -> job types that usually fit it (the student can change them in the form)
JOB_TYPES_FOR_DEGREE = {
    "bachelor": ["internship", "trainee"],
    "master": ["thesis", "internship", "trainee"],
    "doctoral": ["full-time"],
}


def fetch_shared_profile(user_id):
    """The shared student profile as a dict, or None if it is not available."""
    headers = {"X-Service-Token": SERVICE_TOKEN} if SERVICE_TOKEN else {}
    url = f"{BACKEND_URL}/shared/profiles/{user_id}"
    try:
        r = requests.get(url, headers=headers, timeout=10)
    except requests.RequestException as e:
        print(f"Shared backend not reachable ({url}): {e}")
        return None
    if r.status_code != 200:
        print(f"No shared profile for {user_id!r} ({r.status_code})")
        return None
    return r.json()


def career_defaults(user_id):
    """Job preferences pre-filled from the shared profile (empty values if there is none)."""
    shared = fetch_shared_profile(user_id) or {}
    career = shared.get("career") or {}
    studies = shared.get("studies") or {}
    roles = career.get("target_roles") or []
    return {
        "countries": career.get("countries") or [],
        "job_types": JOB_TYPES_FOR_DEGREE.get(studies.get("degree_level"), []),
        "work_mode": "any",
        "target_title": roles[0] if roles else "",
        "interests": [],
    }
# Degree levels in order (the same values as degree_level in the shared profile)
DEGREE_RANK = {"bachelor": 1, "master": 2, "doctoral": 3}


def student_facts(user_id):
    """Student's degree (shared profile first, then CV) and years of work experience (CV)."""
    cv = latest_cv_facts(user_id)
    shared = fetch_shared_profile(user_id) or {}
    degree = (shared.get("studies") or {}).get("degree_level") or cv["highest_degree"]
    return {"degree": degree if degree in DEGREE_RANK else None, "years": cv["experience_years"]}

if __name__ == "__main__":
    # Quick test: python profile_client.py <user id>
    user_id = sys.argv[1] if len(sys.argv) > 1 else input("User ID: ").strip()
    print(career_defaults(user_id))