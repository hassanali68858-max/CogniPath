"""The Tutor's study setup: what a signed-up student enters in place of their Sisu study plan.

Sisu's student data (Ori/Osuva) needs a JYU login and integration access, so the student enters
their programme, start date and completed and planned courses here once. Credits from courses
they cannot tick (free electives, transferred credits) come from the total credits they enter,
as Sisu shows it, minus the ticked courses. Everything else comes from
the shared onboarding profile (``shared/contracts/student_profile.py``), but only while the student
allows personalised suggestions:

- languages and interests (free tags such as "Knowledge graphs" become "knowledge-graphs")
- ``studies.current_courses`` as enrolled courses (seed codes or their linked Sisu codes)
- ``studies.expected_graduation`` as the target graduation

Without an expected graduation, the target is the study start plus the programme's normal length
(``CREDITS_PER_YEAR``).
"""

from __future__ import annotations

import calendar
import math
from datetime import date
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field

from shared.contracts import StudentProfile as SharedProfile

from .catalog import Catalog
from .student import CourseAttainment, Enrollment, StudentProfile

CREDITS_PER_YEAR = 60
MAX_COURSES = 100
MAX_CREDITS = 1000


class CompletedCourse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(..., min_length=1, max_length=20)
    grade: Optional[int] = Field(None, ge=0, le=5)  # None = pass/fail


class StudySetup(BaseModel):
    model_config = ConfigDict(extra="forbid")

    programme_id: str = Field(..., min_length=1, max_length=100)
    study_start: date
    completed: list[CompletedCourse] = Field(default_factory=list, max_length=MAX_COURSES)
    planned: list[str] = Field(default_factory=list, max_length=MAX_COURSES)  # course codes
    credits_so_far: Optional[float] = Field(None, ge=0, le=MAX_CREDITS)  # all completed credits, as Sisu shows


def setup_problems(setup: StudySetup, catalog: Catalog) -> list[str]:
    """What in ``setup`` the catalog does not know; empty when the setup is usable."""
    problems = []
    if setup.programme_id not in {p.id for p in catalog.programmes}:
        problems.append(f"unknown programme {setup.programme_id}")
    known = catalog.courses_by_code
    unknown = sorted({c.code for c in setup.completed} - known.keys() | set(setup.planned) - known.keys())
    if unknown:
        problems.append("unknown courses " + ", ".join(unknown))
    return problems


def student_from_setup(
    user_id: str, setup: StudySetup, shared: Optional[SharedProfile], catalog: Catalog, sisu_links: dict[str, str]
) -> StudentProfile:
    """The Tutor's view of a signed-up student. ``sisu_links`` maps seed codes to Sisu codes.

    Raises ``ValueError`` when the dates do not fit (graduation before the study start).
    """
    shared = shared if shared and shared.consents.personalised_suggestions else None
    completed = [
        CourseAttainment(code=c.code, credits=catalog.courses_by_code[c.code].credits, grade=c.grade)
        for c in setup.completed
    ]
    return StudentProfile(
        user_id=user_id,
        programme_id=setup.programme_id,
        study_start=setup.study_start,
        target_graduation=_target_graduation(setup, shared, catalog),
        completed=completed,
        other_credits=max(0.0, (setup.credits_so_far or 0.0) - sum(c.credits for c in completed)),
        enrolled=_enrolled(shared, catalog, sisu_links, {c.code for c in completed}),
        planned=setup.planned,
        **({"interests": [_tag(i) for i in shared.interests], "languages": shared.languages} if shared else {}),
    )


def _target_graduation(setup: StudySetup, shared: Optional[SharedProfile], catalog: Catalog) -> date:
    if shared and shared.studies.expected_graduation:
        year, month = map(int, shared.studies.expected_graduation.split("-"))
        return date(year, month, calendar.monthrange(year, month)[1])
    programme = catalog.programme(setup.programme_id)
    years = math.ceil(programme.total_credits / CREDITS_PER_YEAR)
    return setup.study_start.replace(year=setup.study_start.year + years)


def _enrolled(
    shared: Optional[SharedProfile], catalog: Catalog, sisu_links: dict[str, str], completed: set[str]
) -> list[Enrollment]:
    if shared is None:
        return []
    seed_code = {sisu.upper(): seed for seed, sisu in sisu_links.items()}
    codes = []
    for code in shared.studies.current_courses:
        tutor_code = code.upper() if code.upper() in catalog.courses_by_code else seed_code.get(code.upper())
        if tutor_code and tutor_code not in completed and tutor_code not in codes:
            codes.append(tutor_code)
    return [Enrollment(code=code) for code in codes]


def _tag(interest: str) -> str:
    return "-".join(interest.lower().split())
