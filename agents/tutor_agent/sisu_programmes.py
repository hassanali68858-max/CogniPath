"""JYU bachelor's and master's degree programmes and their courses, from Sisu's Kori API.

The programme list comes from Kori's degree programme search for the current curriculum period.
At JYU a bachelor's degree is 180 ECTS and a master's degree 120 ECTS, so the target credits
give the level; programmes with other targets (doctoral programmes) are left out.

A programme's courses are the course units its study modules list, with their published
teaching. Rules that let the student choose any course (free electives) list no course units.
Sisu's module structure (specialisations, optional minors) is not modelled: the programme has
one module for all its credits and no mandatory courses. Course tags are the words of the
course name. A seed course linked to a programme course (``sisu_courses.json``) adds its tags
and prerequisites, and its quiz topics move to the Sisu code.
"""

from __future__ import annotations

import logging
from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from typing import Optional

import httpx

from .catalog import Catalog, Course, DegreeLevel, DegreeProgramme, Module
from .kori import KoriClient, SisuCourse, localised
from .tags import name_tags

PROGRAMME_ID_PREFIX = "sisu-"
CREDITS_BY_LEVEL = {DegreeLevel.BACHELOR: 180, DegreeLevel.MASTER: 120}
ALL_STUDIES = Module(id="all-studies", name="All studies", min_credits=1)
MAX_PARALLEL_REQUESTS = 8
COURSE_NAME_STOP_WORDS = frozenset({"and", "the", "for", "introduction", "basics", "advanced", "studies", "course"})

logger = logging.getLogger(__name__)


def fetch_programmes(kori: KoriClient, today: date) -> list[DegreeProgramme]:
    try:
        found = kori.degree_programmes(today)
    except (httpx.HTTPError, KeyError, TypeError) as err:
        logger.warning("Could not load degree programmes from Sisu: %s", err)
        return []
    level_by_credits = {credits: level for level, credits in CREDITS_BY_LEVEL.items()}
    programmes = [
        _programme(p["groupId"], localised(p["name"]), level_by_credits[p["credits"]["min"]])
        for p in found
        if (p.get("credits") or {}).get("min") in level_by_credits
    ]
    return sorted(programmes, key=lambda p: p.name)


def programme_catalog(
    base: Catalog, programme: DegreeProgramme, kori: KoriClient, links: Mapping[str, str], today: date
) -> Catalog:
    """``base`` with only ``programme`` and its courses. ``links`` maps seed codes to Sisu codes."""
    root = kori.module_version(programme.id.removeprefix(PROGRAMME_ID_PREFIX), today)
    if root is None:
        raise KeyError(f"Sisu has no programme {programme.id!r}")
    with ThreadPoolExecutor(MAX_PARALLEL_REQUESTS) as pool:
        groups = _course_unit_groups(root, kori, today, pool)
        units = [u for u in pool.map(lambda g: kori.course_unit_version(g, today), groups) if u]
        found = {c.code: c for c in pool.map(lambda u: _with_offerings(kori, u), units) if c}
    seed_by_sisu = {sisu: base.courses_by_code[seed] for seed, sisu in links.items() if seed in base.courses_by_code}
    courses = [_course(sisu, seed_by_sisu.get(code), links, set(found)) for code, sisu in found.items()]
    topics = [t.model_copy(update={"course_code": links.get(t.course_code, t.course_code)}) for t in base.topics]
    named = programme.model_copy(update={"organisations": _organisation_names(root, kori)})
    return Catalog(programmes=[named], courses=courses, opportunities=base.opportunities, topics=topics)


def _programme(group_id: str, name: str, level: DegreeLevel) -> DegreeProgramme:
    credits = CREDITS_BY_LEVEL[level]
    return DegreeProgramme(
        id=PROGRAMME_ID_PREFIX + group_id,
        name=name,
        total_credits=credits,
        level=level,
        modules=[ALL_STUDIES.model_copy(update={"min_credits": credits})],
    )


def _course_unit_groups(root: dict, kori: KoriClient, today: date, pool: ThreadPoolExecutor) -> list[str]:
    """Group ids of the course units listed anywhere under ``root``, one module level at a time."""
    modules, units = _rule_groups(root.get("rule") or {})
    seen: set[str] = set()
    while modules:
        level = [g for g in dict.fromkeys(modules) if g not in seen]
        seen.update(level)
        modules = []
        for module in pool.map(lambda g: kori.module_version(g, today), level):
            if module:
                more_modules, more_units = _rule_groups(module.get("rule") or {})
                modules += more_modules
                units += more_units
    return list(dict.fromkeys(units))


def _rule_groups(rule: dict) -> tuple[list[str], list[str]]:
    """Module and course unit group ids a Sisu rule tree refers to."""
    modules, units = [], []
    stack = [rule]
    while stack:
        current = stack.pop()
        if current.get("type") == "ModuleRule":
            modules.append(current["moduleGroupId"])
        elif current.get("type") == "CourseUnitRule":
            units.append(current["courseUnitGroupId"])
        stack += [current["rule"]] if current.get("rule") else []
        stack += current.get("rules") or []
    return modules, units


def _with_offerings(kori: KoriClient, unit: dict) -> Optional[SisuCourse]:
    try:
        return kori.with_offerings(unit)
    except ValueError:  # a course unit without credits, such as a thesis seminar
        return None


def _course(sisu: SisuCourse, seed: Optional[Course], links: Mapping[str, str], codes: set[str]) -> Course:
    prerequisites = [links.get(code) for code in seed.prerequisites] if seed else []
    return Course(
        code=sisu.code,
        name=sisu.name,
        credits=sisu.credits,
        module_id=ALL_STUDIES.id,
        tags=sorted({*name_tags(sisu.name, COURSE_NAME_STOP_WORDS), *(seed.tags if seed else [])}),
        prerequisites=[code for code in prerequisites if code in codes],
        offerings=sisu.offerings,
        sisu_code=sisu.code,
        **({"language": sisu.language} if sisu.language else {}),
    )


def _organisation_names(root: dict, kori: KoriClient) -> list[str]:
    """The faculty and department running the programme, and the units above them."""
    names = []
    for ref in root.get("organisations") or []:
        organisation = kori.organisation(ref["organisationId"])
        names.append(localised(organisation["name"]))
        if organisation.get("parentId"):
            names.append(localised(kori.organisation(organisation["parentId"])["name"]))
    return list(dict.fromkeys(names))
