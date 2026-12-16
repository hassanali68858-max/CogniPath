"""Live study data from the University of Jyväskylä: Sisu's public Kori API and Mobility-Online.

Neither source needs a login or holds personal data. A student's completed courses and study
plan are in Sisu's Ori and Osuva APIs, which need a JYU login or integration credentials
from the university, so the student enters them in the Tutor's study setup.

What is live with ``TUTOR_CATALOG_SOURCE=sisu``:

- Seed courses linked to real JYU courses (``data/seed/tutor/sisu_courses.json``) take their
  code, name, credits, teaching language and published offerings from Sisu. The module, tags
  and prerequisites stay as in the seed data. A course that Sisu cannot supply keeps its seed data.
- Summer and winter schools come from a Kori search and replace the seed schools. A school
  without published teaching dates is listed but cannot be applied for yet. Its tags are
  the words of its name.
- JYU's bachelor's and master's programmes (see ``sisu_programmes.py``) can be chosen in the
  study setup besides the seed programmes.
- Erasmus+ destinations come from Mobility-Online (see ``mobility_online.py``) and replace the
  seed exchanges.

A source that cannot be reached gives no schools, programmes or exchanges; there is no fallback
to demo data. Forums have no public source and stay as in the seed data.

Configuration (environment variables):

- ``TUTOR_CATALOG_SOURCE``: ``seed`` (default) or ``sisu``
- ``TUTOR_SISU_URL``: default ``https://sisu.jyu.fi``
"""

from __future__ import annotations

import logging
from collections.abc import Mapping
from datetime import date
from pathlib import Path
from typing import Literal, Optional

import httpx
from pydantic import BaseModel, ConfigDict, Field

from .catalog import Catalog, Course, DegreeProgramme, Opportunity, OpportunityKind, OpportunitySource
from .kori import KoriClient, SisuCourse
from .mobility_online import REQUEST_TIMEOUT_S as PORTAL_TIMEOUT_S
from .mobility_online import MobilityOnlineClient, fetch_exchanges
from .seed import DEFAULT_SEED_DIR, load_catalog, load_sisu_links
from .sisu_programmes import fetch_programmes, programme_catalog
from .tags import name_tags

SOURCE_ENV = "TUTOR_CATALOG_SOURCE"
SISU_URL_ENV = "TUTOR_SISU_URL"
DEFAULT_SISU_URL = "https://sisu.jyu.fi"
REQUEST_TIMEOUT_S = 20.0
JYU_NAME = "University of Jyväskylä"
SCHOOL_KINDS = {OpportunityKind.SUMMER_SCHOOL, OpportunityKind.WINTER_SCHOOL}
# Kori's full-text search also matches other words in the name, so the name must contain one.
SCHOOL_QUERIES = {
    "summer school": OpportunityKind.SUMMER_SCHOOL,
    "kesäkoulu": OpportunityKind.SUMMER_SCHOOL,
    "winter school": OpportunityKind.WINTER_SCHOOL,
    "talvikoulu": OpportunityKind.WINTER_SCHOOL,
}
SCHOOL_NAME_STOP_WORDS = frozenset(
    {"summer", "winter", "school", "schooli", "international", "kesäkoulu", "talvikoulu"}
)
LOAD_ERRORS = (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError)

logger = logging.getLogger(__name__)


class CatalogSource(BaseModel):
    """The catalog the Tutor Agent uses, and what in it came from Sisu."""

    model_config = ConfigDict(frozen=True)

    source: Literal["seed", "sisu"]
    url: Optional[str] = None
    catalog: Catalog
    linked: dict[str, str] = Field(default_factory=dict)  # seed code -> Sisu code, loaded from Sisu
    unavailable: list[str] = Field(default_factory=list)  # linked seed codes Sisu could not supply
    programmes: list[DegreeProgramme] = Field(default_factory=list)  # Sisu programmes, loaded on demand


def catalog_from_env(env: Mapping[str, str], seed_dir: Path = DEFAULT_SEED_DIR) -> CatalogSource:
    seed = load_catalog(seed_dir)
    choice = env.get(SOURCE_ENV, "seed")
    if choice == "seed":
        return CatalogSource(source="seed", catalog=seed)
    if choice != "sisu":
        raise ValueError(f"unknown {SOURCE_ENV} {choice!r}; use 'seed' or 'sisu'")
    url = env.get(SISU_URL_ENV, DEFAULT_SISU_URL)
    today = date.today()
    with httpx.Client(base_url=url, timeout=REQUEST_TIMEOUT_S, follow_redirects=True) as client:
        kori = KoriClient(client)
        synced = sync_catalog(seed, load_sisu_links(seed_dir), kori)
        programmes = fetch_programmes(kori, today)
    with httpx.Client(timeout=PORTAL_TIMEOUT_S, follow_redirects=True) as client:
        exchanges = fetch_exchanges(MobilityOnlineClient(client), today)
    return synced.model_copy(
        update={"url": url, "catalog": with_exchanges(synced.catalog, exchanges), "programmes": programmes}
    )


def load_programme_catalog(source: CatalogSource, programme_id: str, today: date) -> Catalog:
    """The catalog for a student of one Sisu programme. ``KeyError`` for an unknown programme."""
    programme = next((p for p in source.programmes if p.id == programme_id), None)
    if programme is None:
        raise KeyError(f"unknown programme {programme_id!r}")
    with httpx.Client(base_url=source.url or DEFAULT_SISU_URL, timeout=REQUEST_TIMEOUT_S) as client:
        return programme_catalog(source.catalog, programme, KoriClient(client), source.linked, today)


def sync_catalog(seed: Catalog, links: Mapping[str, str], kori: KoriClient) -> CatalogSource:
    """The seed catalog with linked courses and all schools replaced by live Sisu data."""
    courses: list[Course] = []
    linked: dict[str, str] = {}
    unavailable: list[str] = []
    for course in seed.courses:
        sisu_code = links.get(course.code)
        sisu = _fetch(kori, sisu_code) if sisu_code else None
        if sisu is None:
            courses.append(course)
            if sisu_code:
                unavailable.append(course.code)
            continue
        linked[course.code] = sisu.code
        courses.append(_with_sisu_data(course, sisu))
    opportunities = [o for o in seed.opportunities if o.kind not in SCHOOL_KINDS] + _fetch_schools(kori)
    catalog = Catalog(programmes=seed.programmes, courses=courses, opportunities=opportunities, topics=seed.topics)
    return CatalogSource(source="sisu", catalog=catalog, linked=linked, unavailable=unavailable)


def with_exchanges(catalog: Catalog, exchanges: list[Opportunity]) -> Catalog:
    kept = [o for o in catalog.opportunities if o.kind != OpportunityKind.ERASMUS]
    return catalog.model_copy(update={"opportunities": kept + exchanges})


def _fetch_schools(kori: KoriClient) -> list[Opportunity]:
    try:
        schools = _schools(kori)
    except LOAD_ERRORS as err:
        logger.warning("Could not load schools from Sisu: %s", err)
        return []
    return [_school_opportunity(kind, school) for kind, school in schools]


def _schools(kori: KoriClient) -> list[tuple[OpportunityKind, SisuCourse]]:
    units: dict[str, tuple[OpportunityKind, dict]] = {}
    for query, kind in SCHOOL_QUERIES.items():
        for unit in kori.search(query):
            if query in unit["name"].lower():
                units.setdefault(unit["code"], (kind, unit))
    return [(kind, kori.with_offerings(unit)) for kind, unit in units.values()]


def _school_opportunity(kind: OpportunityKind, school: SisuCourse) -> Opportunity:
    """The school's latest published offering gives its dates; with none, it has no dates yet."""
    offering = school.offerings[-1] if school.offerings else None
    dates = (
        {"start": offering.start, "end": offering.end, "application_deadline": offering.registration_deadline}
        if offering
        else {}
    )
    return Opportunity(
        id=f"sisu-{school.code.lower()}",
        kind=kind,
        title=school.name,
        provider=JYU_NAME,
        url=school.url,
        tags=name_tags(school.name, SCHOOL_NAME_STOP_WORDS),
        credits=school.credits,
        source=OpportunitySource.SISU,
        **({"language": school.language} if school.language else {}),
        **dates,
    )


def _fetch(kori: KoriClient, code: str) -> Optional[SisuCourse]:
    try:
        course = kori.course(code)
    except LOAD_ERRORS as err:
        logger.warning("Could not load %s from Sisu: %s", code, err)
        return None
    if course is None:
        logger.warning("Sisu has no current course %s", code)
    return course


def _with_sisu_data(course: Course, sisu: SisuCourse) -> Course:
    update = {"sisu_code": sisu.code, "name": sisu.name, "credits": sisu.credits, "offerings": sisu.offerings}
    if sisu.language:
        update["language"] = sisu.language
    return course.model_copy(update=update)
