from datetime import date

import httpx

from agents.tutor_agent.catalog import DegreeLevel
from agents.tutor_agent.kori import KoriClient
from agents.tutor_agent.sisu_programmes import fetch_programmes, programme_catalog

TODAY = date(2026, 12, 16)
PERIOD = "jy-CP-2026-2027"
PROGRAMMES = [
    {"groupId": "dp-cs-ma", "name": "Master's Degree Programme in Computer Science", "credits": {"min": 120}},
    {"groupId": "dp-cs-ba", "name": "Bachelor's Degree Programme in Computer Science", "credits": {"min": 180}},
    {"groupId": "dp-it-phd", "name": "Doctoral Programme in Information Technology", "credits": {"min": 30}},
]
# dp-cs-ma -> module "advanced" (TIES4570 and a credit-less seminar) -> module "track" (ITKA2004, TIES4570 again)
MODULES = {
    "dp-cs-ma": {
        "rule": {"type": "CompositeRule", "rules": [{"type": "ModuleRule", "moduleGroupId": "advanced"}]},
        "organisations": [{"organisationId": "org-it"}],
    },
    "advanced": {
        "rule": {
            "type": "CreditsRule",
            "rule": {
                "type": "CompositeRule",
                "rules": [
                    {"type": "CourseUnitRule", "courseUnitGroupId": "cu-kg"},
                    {"type": "CourseUnitRule", "courseUnitGroupId": "cu-seminar"},
                    {"type": "ModuleRule", "moduleGroupId": "track"},
                    {"type": "AnyCourseUnitRule"},
                ],
            },
        }
    },
    "track": {
        "rule": {
            "type": "CompositeRule",
            "rules": [
                {"type": "CourseUnitRule", "courseUnitGroupId": "cu-db"},
                {"type": "CourseUnitRule", "courseUnitGroupId": "cu-kg"},
            ],
        }
    },
}
COURSE_UNITS = {
    "cu-kg": {
        "id": "otm-kg",
        "code": "TIES4570",
        "name": {"en": "Knowledge Graphs", "fi": "Tietämysgraafit"},
        "credits": {"min": 5, "max": 5},
        "completionMethods": [{"assessmentItemIds": ["item-kg"]}],
        "possibleAttainmentLanguages": ["urn:code:language:en"],
    },
    "cu-db": {
        "id": "otm-db",
        "code": "ITKA2004",
        "name": {"fi": "Tietokannat ja tiedonhallinta"},
        "credits": {"min": 5, "max": 5},
        "completionMethods": [{"assessmentItemIds": []}],
        "possibleAttainmentLanguages": ["urn:code:language:fi"],
    },
    "cu-seminar": {"id": "otm-sem", "code": "TIES9999", "name": {"en": "Seminar"}, "credits": {"min": 0, "max": 0}},
}
ORGANISATIONS = {
    "org-it": {"name": {"en": "Faculty of Information Technology"}, "parentId": "org-jyu"},
    "org-jyu": {"name": {"en": "University of Jyväskylä"}},
}
KG_LECTURES = {
    "courseUnitRealisationTypeUrn": "urn:code:course-unit-realisation-type:teaching-participation-lectures",
    "activityPeriod": {"startDate": "2027-01-11", "endDate": "2027-03-20"},
    "enrolmentPeriod": {"endDateTime": "2027-01-05T23:59:00"},
}


def test_only_bachelors_and_masters_programmes_are_listed_with_their_real_credits():
    programmes = fetch_programmes(_kori(), TODAY)

    assert [(p.name, p.level, p.total_credits) for p in programmes] == [
        ("Bachelor's Degree Programme in Computer Science", DegreeLevel.BACHELOR, 180),
        ("Master's Degree Programme in Computer Science", DegreeLevel.MASTER, 120),
    ]
    assert [m.min_credits for m in programmes[1].modules] == [120]


def test_no_programmes_are_listed_when_sisu_cannot_be_reached():
    def refuse(request):
        raise httpx.ConnectError("connection refused", request=request)

    assert fetch_programmes(_kori(refuse), TODAY) == []


def test_a_programme_catalog_has_every_course_listed_under_its_modules_once(catalog):
    master = _master(catalog)

    assert sorted(c.code for c in master.courses) == ["ITKA2004", "TIES4570"]  # the credit-less seminar is left out
    databases = master.courses_by_code["ITKA2004"]
    assert (databases.name, databases.language, databases.credits) == ("Tietokannat ja tiedonhallinta", "fi", 5)
    [offering] = master.courses_by_code["TIES4570"].offerings
    assert offering.registration_deadline == date(2027, 1, 5)


def test_a_programme_knows_the_units_running_it(catalog):
    [programme] = _master(catalog).programmes

    assert programme.organisations == ["Faculty of Information Technology", "University of Jyväskylä"]


def test_a_linked_seed_course_gives_its_tags_and_quiz_topics_to_the_sisu_course(catalog):
    master = _master(catalog)

    seed_tags = catalog.courses_by_code["TIES4570"].tags
    assert {"knowledge", "graphs", *seed_tags} <= set(master.courses_by_code["TIES4570"].tags)
    assert any(t.course_code == "TIES4570" for t in master.topics)
    assert master.opportunities == catalog.opportunities


def _master(catalog):
    [master] = [p for p in fetch_programmes(_kori(), TODAY) if p.level == DegreeLevel.MASTER]
    return programme_catalog(catalog, master, _kori(), {"TIES4570": "TIES4570", "COG2500": "ITKA2004"}, TODAY)


def _kori(handler=None) -> KoriClient:
    transport = httpx.MockTransport(handler or _fake_kori)
    return KoriClient(httpx.Client(base_url="https://sisu.example", transport=transport))


def _fake_kori(request: httpx.Request) -> httpx.Response:
    path, params = request.url.path, request.url.params
    if path == "/kori/api/module-search":
        return httpx.Response(200, json={"searchResults": PROGRAMMES})
    if path == "/kori/api/modules/by-group-id":
        module = MODULES.get(params["groupId"])
        return httpx.Response(200, json=[{**module, "curriculumPeriodIds": [PERIOD]}] if module else [])
    if path == "/kori/api/course-units/by-group-id":
        unit = COURSE_UNITS[params["groupId"]]
        return httpx.Response(200, json=[{**unit, "curriculumPeriodIds": [PERIOD]}])
    if path == "/kori/api/course-unit-realisations/published":
        return httpx.Response(200, json=[KG_LECTURES] if params["assessmentItemId"] == "item-kg" else [])
    if path.startswith("/kori/api/organisations/"):
        return httpx.Response(200, json=ORGANISATIONS[path.rsplit("/", 1)[1]])
    return httpx.Response(404)
