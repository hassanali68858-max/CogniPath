"""Classifier: read each job ad ONCE and save facts the filters and the score need.

For every posting that was not classified yet, one LLM call finds:
  country          ISO 3166 code where the job is, e.g. "FI" (None = not stated)
  work_mode        remote / hybrid / onsite (None = not stated)
  job_type         full-time / part-time / internship / thesis / trainee (same choices as the form)
  required_degree  bachelor / master / doctoral (None = no degree asked)
  required_years   years of work experience asked (0 = none asked)
The answers are saved on career.job_postings, so a posting is never asked about twice.
"""
import json
import re
import sys

import pycountry
from db import engine
from llm import ask_llm
from sqlalchemy import text

# The allowed answers are the same choices the student sees in the form and the profile
WORK_MODES = {"remote", "hybrid", "onsite"}
JOB_TYPES = {"full-time", "part-time", "internship", "thesis", "trainee"}
DEGREES = {"bachelor", "master", "doctoral"}


def ensure_columns():
    """Add the classifier columns the first time (safe to run again)."""
    with engine.begin() as conn:
        for column, kind in [("country", "TEXT"), ("work_mode", "TEXT"), ("job_type", "TEXT"),
                             ("required_degree", "TEXT"), ("required_years", "REAL"),
                             ("classified_at", "TIMESTAMP")]:
            conn.execute(text(f"ALTER TABLE career.job_postings ADD COLUMN IF NOT EXISTS {column} {kind}"))


def pick(value, allowed):
    """The value in lower case if it is one of the allowed answers, else None."""
    value = str(value or "").strip().lower()
    return value if value in allowed else None


def classify(title, company, ad):
    """Ask the LLM once for all facts of one job ad. Returns a dict (unknown facts = None)."""
    prompt = (
        f"Job ad for '{title}' at {company}:\n{ad[:3000]}\n\n"
        "Answer ONLY with JSON with these keys:\n"
        '"country": ISO 3166 two-letter code of the ONE country where the job is, '
        'or null if not stated or if it is a region (e.g. EU) or many countries\n'
        '"work_mode": "remote", "hybrid", "onsite" or null if the ad does not say\n'
        '"job_type": "full-time", "part-time", "internship", "thesis" or "trainee"\n'
        '"required_degree": "bachelor", "master", "doctoral" or null if no degree is asked\n'
        '"required_years": number of years of work experience asked (0 if none)'
    )
    try:
        answer = ask_llm(prompt)
    except Exception as e:
        print("LLM not available:", e)
        return None
    # The model may add words around the JSON: take only the {...} part
    found = re.search(r"\{.*\}", answer, re.S)
    try:
        data = json.loads(found.group(0)) if found else {}
    except json.JSONDecodeError:
        data = {}
    country = str(data.get("country") or "").strip().upper()
    try:
        years = max(0.0, float(data.get("required_years") or 0))
    except (TypeError, ValueError):
        years = 0.0
    return {
        # Only real ISO 3166 countries: a region such as "EU" is not saved
        "country": country if pycountry.countries.get(alpha_2=country) else None,
        "work_mode": pick(data.get("work_mode"), WORK_MODES),
        "job_type": pick(data.get("job_type"), JOB_TYPES),
        "required_degree": pick(data.get("required_degree"), DEGREES),
        "required_years": years,
    }


def run(limit=None):
    """Classify every posting that has not been classified yet (at most `limit` of them)."""
    ensure_columns()
    with engine.connect() as conn:
        rows = conn.execute(text(
            "SELECT job_posting_id, title, company, description FROM career.job_postings "
            "WHERE classified_at IS NULL ORDER BY job_posting_id"
        )).mappings().all()
    rows = rows[:limit] if limit else rows
    print(f"Postings to classify: {len(rows)}")
    for r in rows:
        facts = classify(r["title"], r["company"], r["description"] or "")
        if facts is None:
            break  # LLM is down: try again on the next run
        with engine.begin() as conn:
            conn.execute(text(
                "UPDATE career.job_postings SET country = :country, work_mode = :work_mode, "
                "job_type = :job_type, required_degree = :required_degree, "
                "required_years = :required_years, classified_at = NOW() WHERE job_posting_id = :id"
            ), {**facts, "id": r["job_posting_id"]})
        print(f"{r['title']} - {r['company']}: {facts}")


if __name__ == "__main__":
    # Usage: python classifier.py          (all new postings)
    #        python classifier.py 3        (only 3, for a quick test)
    run(int(sys.argv[1]) if len(sys.argv) > 1 else None)
