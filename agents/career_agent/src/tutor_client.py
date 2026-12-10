"""Ask the Tutor Agent (shared backend, port 8000) which courses can close a skill gap.

GET /tutor/{user_id}/courses returns the next offering of each course the student has not taken.
If the backend is not running or the Tutor does not know the student, Career works without it.
"""
import os
import re
from datetime import date
from pathlib import Path

import requests
from dotenv import load_dotenv

# Read settings from agents/career_agent/.env
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

# The Tutor API is inside the same shared backend as the Planner
TUTOR_URL = os.getenv("PLANNER_URL", "http://127.0.0.1:8000")
# Only needed when the backend sets SERVICE_TOKEN (empty = local demo)
SERVICE_TOKEN = os.getenv("SERVICE_TOKEN", "")


def fetch_courses(user_id):
    """Upcoming courses of this student from the Tutor Agent, or [] if not available."""
    headers = {"X-Service-Token": SERVICE_TOKEN} if SERVICE_TOKEN else {}
    url = f"{TUTOR_URL}/tutor/{user_id}/courses"
    try:
        r = requests.get(url, headers=headers, timeout=15)
    except requests.RequestException as e:
        print(f"Tutor API not reachable ({url}): {e}. Learn items without Tutor courses.")
        return []
    if r.status_code != 200:
        print(f"Tutor has no courses for {user_id!r} ({r.status_code}). Learn items without Tutor courses.")
        return []
    courses = r.json()
    print(f"Courses from the Tutor Agent: {len(courses)}")
    return courses


def words(text):
    """Topic words of a name: 'DatabaseManagement' -> {'database', 'management'}."""
    spaced = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", text)  # split CamelCase
    # Short words ("and", "for", "data") say little about the topic; drop a plural "s"
    return {w[:-1] if w.endswith("s") else w
            for w in re.findall(r"[a-z]+", spaced.lower()) if len(w) >= 5}


def course_for_skill(skill, courses):
    """The open Tutor course that best covers the skill, or None.

    A course fits when at least half of the skill's words are in the course name
    and at least half of the course name's words are in the skill.
    """
    need = words(skill)
    today = date.today().isoformat()
    best, best_score = None, (0, 0.0)
    for c in courses:
        if c.get("registration_deadline", "") < today:
            continue  # registration is closed: the student cannot take it
        have = words(c["name"])
        shared = len(need & have)
        if not shared or shared * 2 < len(need) or shared * 2 < len(have):
            continue
        # More shared words first; on a tie, the course that is more about this skill
        score = (shared, shared / len(have))
        if score > best_score:
            best, best_score = c, score
    return best


def course_for_skill(skill, courses):
    """First open course whose name has every word of the skill, or None."""
    need = stems(skill)
    if not need:
        return None
    today = date.today().isoformat()
    for c in courses:  # the Tutor sends them soonest first
        if c.get("registration_deadline", "") < today:
            continue  # registration is closed: the student cannot take it
        if need <= stems(c["name"]):
            return c
    return None