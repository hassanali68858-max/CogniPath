"""Client for JYU Sisu's public Kori API: course units, their teaching, and degree programmes.

Kori needs no login and holds no personal data. Course names are plain strings in searches
(which answer in ``uiLang``) and localised dictionaries elsewhere. Documents have versions per
curriculum period (``jy-CP-2026-2027``); the ``*_version`` methods return the current one.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Optional

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .catalog import CourseOffering

JYU_UNIVERSITY_ID = "jyu-university-root-id"
SEARCH_LIMIT = 10
MAX_PROGRAMMES = 500
EXAM_TYPE_PREFIX = "urn:code:course-unit-realisation-type:exam"
LANGUAGE_URN_PREFIX = "urn:code:language:"
NAME_LANGUAGES = ("en", "fi", "sv")
ACADEMIC_YEAR_START_MONTH = 8


class SisuCourse(BaseModel):
    model_config = ConfigDict(frozen=True)

    code: str
    name: str
    url: str
    credits: float = Field(..., gt=0)
    language: Optional[str] = None
    offerings: list[CourseOffering]


class KoriClient:
    def __init__(self, client: httpx.Client, university_id: str = JYU_UNIVERSITY_ID) -> None:
        self._client = client
        self._university_id = university_id

    def course(self, code: str) -> Optional[SisuCourse]:
        unit = next((unit for unit in self.search(code) if unit["code"] == code), None)
        return self.with_offerings(unit) if unit else None

    def search(self, query: str) -> list[dict]:
        found = self._get(
            "/kori/api/course-unit-search",
            {
                "fullTextQuery": query,
                "limit": SEARCH_LIMIT,
                "start": 0,
                "uiLang": "en",
                "universityOrgId": self._university_id,
                "validity": "ONGOING_AND_FUTURE",
            },
        )
        return found["searchResults"]

    def with_offerings(self, unit: dict) -> SisuCourse:
        """``unit`` with its published teaching; ``ValueError`` when it has no credits."""
        realisations = [r for item_id in _assessment_items(unit) for r in self._realisations(item_id)]
        url = f"{str(self._client.base_url).rstrip('/')}/student/courseunit/{unit['id']}/brochure"
        return _sisu_course(unit, realisations, url)

    def degree_programmes(self, today: date) -> list[dict]:
        found = self._get(
            "/kori/api/module-search",
            {
                "curriculumPeriodId": curriculum_period(today),
                "universityId": self._university_id,
                "moduleType": "DegreeProgramme",
                "limit": MAX_PROGRAMMES,
                "start": 0,
                "uiLang": "en",
            },
        )
        return found["searchResults"]

    def module_version(self, group_id: str, today: date) -> Optional[dict]:
        return self._version("/kori/api/modules/by-group-id", group_id, today)

    def course_unit_version(self, group_id: str, today: date) -> Optional[dict]:
        return self._version("/kori/api/course-units/by-group-id", group_id, today)

    def organisation(self, organisation_id: str) -> dict:
        return self._get(f"/kori/api/organisations/{organisation_id}", {})

    def _version(self, path: str, group_id: str, today: date) -> Optional[dict]:
        return _current(self._get(path, {"groupId": group_id, "universityId": self._university_id}), today)

    def _realisations(self, assessment_item_id: str) -> list[dict]:
        return self._get("/kori/api/course-unit-realisations/published", {"assessmentItemId": assessment_item_id})

    def _get(self, path: str, params: dict) -> dict | list:
        response = self._client.get(path, params=params)
        response.raise_for_status()
        return response.json()


def curriculum_period(today: date) -> str:
    first = today.year if today.month >= ACADEMIC_YEAR_START_MONTH else today.year - 1
    return f"jy-CP-{first}-{first + 1}"


def localised(name: str | dict) -> str:
    if isinstance(name, str):
        return name
    return next((name[lang] for lang in NAME_LANGUAGES if name.get(lang)), next(iter(name.values())))


def _current(versions: list[dict], today: date) -> Optional[dict]:
    period = curriculum_period(today)
    return next((v for v in versions if period in v.get("curriculumPeriodIds", [])), versions[-1] if versions else None)


def _assessment_items(unit: dict) -> list[str]:
    """Searches list the items directly; full course units list them per completion method."""
    if "assessmentItemIds" in unit:
        return unit["assessmentItemIds"]
    methods = unit.get("completionMethods") or [{}]
    return methods[0].get("assessmentItemIds", [])


def _sisu_course(unit: dict, realisations: list[dict], url: str) -> SisuCourse:
    offerings = sorted((o for o in map(_offering, realisations) if o is not None), key=lambda o: o.start)
    teaching = [r for r in realisations if not _is_exam(r)]
    languages = [r["teachingLanguageUrn"] for r in teaching if r.get("teachingLanguageUrn")]
    languages += unit.get("attainmentLanguageUrns") or unit.get("possibleAttainmentLanguages") or []
    return SisuCourse(
        code=unit["code"],
        name=localised(unit["name"]),
        url=url,
        credits=_credits(unit["credits"]),
        language=languages[0].removeprefix(LANGUAGE_URN_PREFIX) if languages else None,
        offerings=offerings,
    )


def _credits(credits: dict) -> float:
    """The minimum, or the maximum when a course can be taken for 0 credits."""
    value = credits.get("min") or credits.get("max")
    if not value:
        raise ValueError("course unit has no credits")
    return value


def _offering(realisation: dict) -> Optional[CourseOffering]:
    """A teaching realisation as a course offering; ``None`` for exams and unusable dates.

    Sisu date ranges exclude their end. Sisu often allows enrolment after a course has
    started, but the Tutor proposes registering by the start day.
    """
    if _is_exam(realisation):
        return None
    try:
        period = realisation["activityPeriod"]
        start = date.fromisoformat(period["startDate"])
        end = date.fromisoformat(period["endDate"]) - timedelta(days=1)
        enrolment_end = (realisation.get("enrolmentPeriod") or {}).get("endDateTime")
        deadline = (datetime.fromisoformat(enrolment_end) - timedelta(seconds=1)).date() if enrolment_end else start
        return CourseOffering(period=f"{start:%b %Y}", start=start, end=end, registration_deadline=min(deadline, start))
    except (KeyError, TypeError, ValueError, ValidationError):
        return None


def _is_exam(realisation: dict) -> bool:
    return str(realisation.get("courseUnitRealisationTypeUrn", "")).startswith(EXAM_TYPE_PREFIX)
