"""Tutor Agent routes: run the agent for a student, take quizzes, and hand proposals to the Planner.

A signed-up student enters a study setup once (``PUT /tutor/{user_id}/studies``); the Tutor
combines it with the shared onboarding profile (see ``agents/tutor_agent/studies.py``). Seeded demo
students need no setup. Course data comes from the seed files or, with ``TUTOR_CATALOG_SOURCE=sisu``,
live from JYU Sisu (see ``agents/tutor_agent/sisu.py``).

Study setups, quiz attempts and open quizzes are kept in the database (``backend/tutor_store.py``).
The student's accept and reject decisions are read from the Planner's store and never changed here.
"""

from __future__ import annotations

import os
import random
from datetime import date
from functools import lru_cache
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from agents.planner_agent.api import Store
from agents.planner_agent.store import PlannerStore, ProposalStatus
from agents.tutor_agent import TutorContext, TutorOutput, run
from agents.tutor_agent.catalog import Catalog
from agents.tutor_agent.course_opportunity import UpcomingCourse, upcoming_courses
from agents.tutor_agent.quiz import (
    QuestionGenerator,
    Quiz,
    build_quiz,
    generator_from_env,
    grade_quiz,
    topic_mastery,
)
from agents.tutor_agent.seed import load_sisu_links, load_student
from agents.tutor_agent.sisu import CatalogSource, catalog_from_env
from agents.tutor_agent.student import PlannerDecisions, StudentProfile
from agents.tutor_agent.studies import StudySetup, setup_problems, student_from_setup
from shared.contracts import SourceAgent

from .accounts import get_accounts
from .tutor_store import TutorData, TutorStore

MAX_QUESTIONS = 10

router = APIRouter(prefix="/tutor", tags=["tutor"])

Today = Query(None, description="Planning start day; default: today")
Days = Query(14, ge=1, le=28, description="Planner horizon in days")


@lru_cache(maxsize=1)
def question_generator() -> QuestionGenerator:
    return generator_from_env(os.environ, random.Random())


Generator = Annotated[QuestionGenerator, Depends(question_generator)]


def tutor_student(user_id: str, store: Store, tutor: TutorData) -> StudentProfile:
    """The student as the Tutor sees them: study setup (or seed data), quiz attempts and decisions."""
    profile = _setup_or_seed_student(user_id, store, tutor)
    return profile.model_copy(
        update={
            "quiz_history": [*profile.quiz_history, *tutor.quiz_attempts(user_id)],
            "decisions": planner_decisions(store, user_id),
        }
    )


Student = Annotated[StudentProfile, Depends(tutor_student)]


class QuizRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    topic_id: str = Field(..., min_length=1, max_length=100)
    questions: int = Field(5, ge=1, le=MAX_QUESTIONS)


class QuestionView(BaseModel):
    prompt: str
    options: list[str]


class QuizView(BaseModel):
    """A quiz without its answers."""

    quiz_id: str
    topic_id: str
    topic_name: str
    questions: list[QuestionView]


class QuizAnswers(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answers: list[Annotated[int, Field(ge=0)]] = Field(..., min_length=1, max_length=MAX_QUESTIONS)


class QuizResult(BaseModel):
    topic_id: str
    correct: int
    total: int
    answer_indexes: list[int]
    mastery_before: Optional[float]
    mastery_after: float


class CatalogInfo(BaseModel):
    source: str
    url: Optional[str]
    linked: dict[str, str]
    unavailable: list[str]


class ProgrammeOption(BaseModel):
    id: str
    name: str


class CourseOption(BaseModel):
    code: str  # the code the study setup uses
    label: str  # the code and name the student knows (the Sisu code when linked)
    credits: float


class CatalogOptions(BaseModel):
    programmes: list[ProgrammeOption]
    courses: list[CourseOption]


@router.get("/catalog/source")
def catalog_source() -> CatalogInfo:
    """Where the course data comes from, and which seed courses Sisu replaced."""
    source = _catalog_source()
    return CatalogInfo(source=source.source, url=source.url, linked=source.linked, unavailable=source.unavailable)


@router.get("/catalog/options")
def catalog_options() -> CatalogOptions:
    """The programmes and courses a student can choose from in the study setup."""
    catalog = _catalog()
    return CatalogOptions(
        programmes=[ProgrammeOption(id=p.id, name=p.name) for p in catalog.programmes],
        courses=[CourseOption(code=c.code, label=c.label, credits=c.credits) for c in catalog.courses],
    )


@router.get("/{user_id}/studies")
def get_study_setup(user_id: str, tutor: TutorData) -> StudySetup:
    setup = tutor.study_setup(user_id)
    if setup is None:
        raise HTTPException(404, f"no study setup for student {user_id!r}")
    return setup


@router.put("/{user_id}/studies")
def put_study_setup(user_id: str, setup: StudySetup, store: Store, tutor: TutorData) -> StudySetup:
    """Save the student's study setup; it replaces any earlier one."""
    problems = setup_problems(setup, _catalog())
    if problems:
        raise HTTPException(422, "; ".join(problems))
    try:
        _student_from_setup(user_id, setup, store)
    except ValueError as err:
        raise HTTPException(422, str(err)) from err
    tutor.save_study_setup(user_id, setup)
    return setup


@router.get("/{user_id}/courses")
def courses(student: Student, today: Optional[date] = Today) -> list[UpcomingCourse]:
    """The next offering of each course the student has not taken yet, soonest first."""
    return upcoming_courses(student, _catalog(), today or date.today())


@router.get("/{user_id}/report")
def report(student: Student, today: Optional[date] = Today, days: int = Days) -> TutorOutput:
    """Progress report, topic mastery, forum links and proposals for the frontend. Stores nothing."""
    return run(student, _context(today, days))


@router.post("/{user_id}/proposals", status_code=201)
def send_proposals(
    user_id: str, student: Student, store: Store, today: Optional[date] = Today, days: int = Days
) -> dict:
    """Store the Tutor Agent's proposals for the Planner.

    Active Tutor proposals that the agent no longer makes (for example a quiz on a
    topic that is now strong) are withdrawn, so the Planner does not keep planning them.
    """
    proposals = run(student, _context(today, days)).proposals
    stored = store.upsert_proposals(proposals)
    withdrawn = withdraw_stale_tutor_proposals(store, user_id, {p.proposal_id for p in proposals})
    return {"user_id": user_id, "stored": stored, "withdrawn": withdrawn}


@router.post("/{user_id}/quizzes", status_code=201)
def new_quiz(user_id: str, body: QuizRequest, student: Student, tutor: TutorData, generator: Generator) -> QuizView:
    """Build a quiz on one topic. The answers stay on the server until the quiz is graded."""
    quiz = _build_quiz(body.topic_id, generator, body.questions)
    return QuizView(
        quiz_id=tutor.add_open_quiz(user_id, quiz),
        topic_id=quiz.topic_id,
        topic_name=_catalog().topics_by_id[quiz.topic_id].name,
        questions=[QuestionView(prompt=q.prompt, options=q.options) for q in quiz.questions],
    )


@router.post("/{user_id}/quizzes/{quiz_id}/answers")
def submit_answers(
    user_id: str, quiz_id: str, body: QuizAnswers, student: Student, tutor: TutorData, today: Optional[date] = Today
) -> QuizResult:
    """Grade the answers once and add the attempt to the student's quiz history."""
    quiz = tutor.take_open_quiz(user_id, quiz_id)
    if quiz is None:
        raise HTTPException(404, f"no open quiz {quiz_id!r} for student {user_id!r}")
    try:
        attempt = grade_quiz(quiz, body.answers, today or date.today())
    except ValueError as err:
        raise HTTPException(422, str(err)) from err
    tutor.add_quiz_attempt(user_id, attempt)
    topic_id = quiz.topic_id
    return QuizResult(
        topic_id=topic_id,
        correct=attempt.correct,
        total=attempt.total,
        answer_indexes=[q.answer_index for q in quiz.questions],
        mastery_before=topic_mastery(student.quiz_history, topic_id),
        mastery_after=topic_mastery([*student.quiz_history, attempt], topic_id),
    )


def withdraw_stale_tutor_proposals(store: PlannerStore, user_id: str, current_ids: set[str]) -> list[str]:
    stale = [
        p.proposal_id
        for p in store.list_proposals(user_id)
        if p.source_agent == SourceAgent.TUTOR and p.proposal_id not in current_ids
    ]
    for proposal_id in stale:
        store.set_proposal_status(user_id, proposal_id, ProposalStatus.WITHDRAWN)
    return stale


def planner_decisions(store: PlannerStore, user_id: str) -> PlannerDecisions:
    """Tutor suggestions the student scheduled (accepted) or rejected in the Planner."""
    rejected = store.list_proposals(user_id, statuses=[ProposalStatus.REJECTED])
    return PlannerDecisions(
        accepted={s["proposal_id"] for s in store.scheduled(user_id) if SourceAgent.TUTOR in s["source_agents"]},
        rejected={p.proposal_id for p in rejected if p.source_agent == SourceAgent.TUTOR},
    )


def tutor_today() -> date:
    """The day the Tutor plans from outside a request's own ``today``; tests override it."""
    return date.today()


def tutor_context(today: date, days: int) -> TutorContext:
    return TutorContext(today=today, horizon_days=days, catalog=_catalog())


def _context(today: Optional[date], days: int) -> TutorContext:
    return tutor_context(today or date.today(), days)


def _setup_or_seed_student(user_id: str, store: PlannerStore, tutor: TutorStore) -> StudentProfile:
    setup = tutor.study_setup(user_id)
    if setup is not None:
        return _student_from_setup(user_id, setup, store)
    try:
        return load_student(user_id)
    except KeyError as err:
        raise HTTPException(404, f"no Tutor data for student {user_id!r}") from err


def _student_from_setup(user_id: str, setup: StudySetup, store: PlannerStore) -> StudentProfile:
    shared = get_accounts(store).get_profile(user_id)
    return student_from_setup(user_id, setup, shared, _catalog(), load_sisu_links())


def _build_quiz(topic_id: str, generator: QuestionGenerator, count: int) -> Quiz:
    try:
        return build_quiz(topic_id, _catalog(), generator, count)
    except KeyError as err:
        raise HTTPException(404, f"unknown topic {topic_id!r}") from err
    except ValueError as err:
        raise HTTPException(422, str(err)) from err


def _catalog() -> Catalog:
    return _catalog_source().catalog


@lru_cache(maxsize=1)
def _catalog_source() -> CatalogSource:
    """Loaded once; with Sisu as the source, restart the backend to load new course data."""
    return catalog_from_env(os.environ)
