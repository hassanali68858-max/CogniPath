"""Tutor Agent data in the shared database, so it survives a backend restart.

  tutor.study_setups    one row per student: the study setup (agents/tutor_agent/studies.py)
  tutor.quiz_attempts   one row per graded quiz taken in the app
  tutor.open_quizzes    quizzes handed out but not graded yet, with their answers

A generated quiz (for example by an LLM) cannot be rebuilt, so it is kept until the student submits it
once. Each student keeps at most ``MAX_OPEN_QUIZZES_PER_STUDENT``.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Optional
from weakref import WeakKeyDictionary

from fastapi import Depends
from sqlalchemy import JSON, Date, DateTime, Integer, MetaData, String, delete, select, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from agents.planner_agent.api import Store
from agents.planner_agent.store import PlannerStore
from agents.tutor_agent.quiz import Quiz
from agents.tutor_agent.student import QuizAttempt
from agents.tutor_agent.studies import StudySetup

TUTOR_SCHEMA = "tutor"
MAX_OPEN_QUIZZES_PER_STUDENT = 20


class TutorBase(DeclarativeBase):
    metadata = MetaData(schema=TUTOR_SCHEMA)


def _now() -> datetime:
    return datetime.now()


class StudySetupRow(TutorBase):
    __tablename__ = "study_setups"

    user_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    data: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)


class QuizAttemptRow(TutorBase):
    __tablename__ = "quiz_attempts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(100), index=True)
    topic_id: Mapped[str] = mapped_column(String(100))
    correct: Mapped[int] = mapped_column(Integer)
    total: Mapped[int] = mapped_column(Integer)
    taken_on: Mapped[date] = mapped_column(Date)


class OpenQuizRow(TutorBase):
    __tablename__ = "open_quizzes"

    quiz_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(100), index=True)
    data: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)


class TutorStore:
    def __init__(self, store: PlannerStore):
        engine = store.engine
        if store.is_postgres:
            with engine.begin() as conn:
                conn.execute(text(f"CREATE SCHEMA IF NOT EXISTS {TUTOR_SCHEMA}"))
        else:  # no schemas on SQLite: plain table names
            engine = engine.execution_options(schema_translate_map={TUTOR_SCHEMA: None})
        TutorBase.metadata.create_all(engine)
        self._session = sessionmaker(engine, expire_on_commit=False)

    def study_setup(self, user_id: str) -> Optional[StudySetup]:
        with self._session() as s:
            row = s.get(StudySetupRow, user_id)
            return StudySetup.model_validate(row.data) if row else None

    def save_study_setup(self, user_id: str, setup: StudySetup) -> None:
        with self._session.begin() as s:
            s.merge(StudySetupRow(user_id=user_id, data=setup.model_dump(mode="json")))

    def quiz_attempts(self, user_id: str) -> list[QuizAttempt]:
        with self._session() as s:
            rows = s.scalars(
                select(QuizAttemptRow).where(QuizAttemptRow.user_id == user_id).order_by(QuizAttemptRow.id)
            )
            return [
                QuizAttempt(topic_id=r.topic_id, correct=r.correct, total=r.total, taken_on=r.taken_on) for r in rows
            ]

    def add_quiz_attempt(self, user_id: str, attempt: QuizAttempt) -> None:
        with self._session.begin() as s:
            s.add(QuizAttemptRow(user_id=user_id, **attempt.model_dump()))

    def add_open_quiz(self, user_id: str, quiz: Quiz) -> str:
        quiz_id = uuid.uuid4().hex
        with self._session.begin() as s:
            s.add(OpenQuizRow(quiz_id=quiz_id, user_id=user_id, data=quiz.model_dump(mode="json")))
            s.flush()
            newest = (
                select(OpenQuizRow.quiz_id)
                .where(OpenQuizRow.user_id == user_id)
                .order_by(OpenQuizRow.created_at.desc())
                .limit(MAX_OPEN_QUIZZES_PER_STUDENT)
            )
            s.execute(delete(OpenQuizRow).where(OpenQuizRow.user_id == user_id, OpenQuizRow.quiz_id.not_in(newest)))
        return quiz_id

    def take_open_quiz(self, user_id: str, quiz_id: str) -> Optional[Quiz]:
        """The quiz, removed so it is graded only once; None if it is not this student's open quiz."""
        with self._session.begin() as s:
            data = s.scalar(
                delete(OpenQuizRow)
                .where(OpenQuizRow.quiz_id == quiz_id, OpenQuizRow.user_id == user_id)
                .returning(OpenQuizRow.data)
            )
            return Quiz.model_validate(data) if data else None


_stores: WeakKeyDictionary[PlannerStore, TutorStore] = WeakKeyDictionary()


def get_tutor_store(store: Store) -> TutorStore:
    if store not in _stores:
        _stores[store] = TutorStore(store)
    return _stores[store]


TutorData = Annotated[TutorStore, Depends(get_tutor_store)]
