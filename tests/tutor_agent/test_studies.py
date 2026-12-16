from datetime import date

import pytest

from agents.tutor_agent.seed import load_sisu_links
from agents.tutor_agent.studies import CompletedCourse, StudySetup, setup_problems, student_from_setup
from shared.contracts import Consents, Studies
from shared.contracts import StudentProfile as SharedProfile

SETUP = StudySetup(
    programme_id="msc-cognitive-computing-demo",
    study_start=date(2026, 9, 1),
    completed=[CompletedCourse(code="COG1001", grade=4)],
    planned=["COG2100"],
)


def _shared():
    studies = Studies(current_courses=["ITKA2004", "TIES4570", "NOPE123", "COG1001"], expected_graduation="2028-06")
    return SharedProfile(user_id="u_1", interests=["Knowledge graphs", "AI"], languages=["en", "fi"], studies=studies)


def test_the_shared_profile_fills_interests_courses_and_graduation(catalog):
    student = student_from_setup("u_1", SETUP, _shared(), catalog, load_sisu_links())

    assert student.interests == ["knowledge-graphs", "ai"]
    assert student.languages == ["en", "fi"]
    assert student.enrolled_codes == {"COG2500", "TIES4570"}  # ITKA2004 is COG2500's Sisu code; done or unknown dropped
    assert student.target_graduation == date(2028, 6, 30)
    assert student.completed_credits == 5 and student.planned == ["COG2100"]


def test_credits_so_far_beyond_the_ticked_courses_count_as_other_credits(catalog):
    with_total = SETUP.model_copy(update={"credits_so_far": 95})

    student = student_from_setup("u_1", with_total, None, catalog, load_sisu_links())

    assert (student.other_credits, student.completed_credits) == (90, 95)


def test_credits_so_far_below_the_ticked_courses_add_nothing(catalog):
    student = student_from_setup("u_1", SETUP.model_copy(update={"credits_so_far": 2}), None, catalog, {})

    assert (student.other_credits, student.completed_credits) == (0, 5)


def test_without_consent_the_shared_profile_is_not_used(catalog):
    shared = _shared().model_copy(update={"consents": Consents(personalised_suggestions=False)})

    student = student_from_setup("u_1", SETUP, shared, catalog, load_sisu_links())

    assert student.interests == [] and student.languages == ["en"] and student.enrolled == []
    assert student.target_graduation == date(2028, 9, 1)  # 120 ECTS at 60 per year


def test_graduation_before_the_study_start_is_rejected(catalog):
    shared = _shared().model_copy(update={"studies": Studies(expected_graduation="2026-05")})
    with pytest.raises(ValueError):
        student_from_setup("u_1", SETUP, shared, catalog, load_sisu_links())


def test_setup_problems_name_unknown_programmes_and_courses(catalog):
    assert setup_problems(SETUP, catalog) == []
    bad = SETUP.model_copy(update={"programme_id": "nope", "planned": ["XX1"]})
    assert setup_problems(bad, catalog) == ["unknown programme nope", "unknown courses XX1"]
