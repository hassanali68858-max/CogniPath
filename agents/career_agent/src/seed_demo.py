"""Load the Career Agent demo students from data/seed/career/students.json.

Same idea as the Tutor Agent's seed: demo users (e.g. student001), no real personal data.
Usage: python seed_demo.py
"""
import json
from pathlib import Path

from db import save_cv, save_user_profile

# Repo root / data / seed / career / students.json
SEED_FILE = Path(__file__).resolve().parents[3] / "data" / "seed" / "career" / "students.json"


if __name__ == "__main__":
    students = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    for s in students:
        save_user_profile(s["user_id"], s["countries"], s["job_types"],
                          s["work_mode"], s["target_title"], s["interests"])
        # No CV file: only the skill list, as if it was read from a CV
        save_cv(s["user_id"], "", "", s["skills"])
        print(f"Seeded {s['user_id']}: {len(s['skills'])} skills, goal {s['target_title']!r}")