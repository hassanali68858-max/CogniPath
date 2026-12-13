"""Database storage for the Planner (PostgreSQL in Docker, SQLite for quick local runs and tests).

One PostgreSQL database ``cognipath``, one schema per agent (team decision):

  shared.users                    the only common table; the Planner only adds missing user_ids
  planner.profiles                one row per user: PlannerProfile as JSON
  planner.proposals               one row per (user, proposal_id): ActivityProposal as JSON + status
  planner.plans                   one row per plan alternative: Plan as JSON + run_id, mode, status
  planner.decisions               audit log of every accept / reject the user makes
  planner.scheduled_activities    the user's accepted sessions, one row each (other agents may read it)

The Planner never writes another agent's schema. Agents send proposals through the API.
On SQLite (no schemas) the same tables are created without the schema prefix.

Whole Pydantic models are stored as JSON, with the columns we filter on copied
next to them. This keeps the schema small while the contracts are still changing.

Choose the database with the DATABASE_URL environment variable:

  postgresql+psycopg://cognipath:cognipath@localhost:5432/cognipath   (docker compose)
  sqlite:///cognipath_dev.db                                           (default, no setup)
"""

from __future__ import annotations

import os
from datetime import datetime
from enum import Enum
from typing import Iterable, Optional

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
    Integer,
    MetaData,
    String,
    Text,
    create_engine,
    delete,
    func,
    inspect,
    select,
    text,
)
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker
from sqlalchemy.pool import StaticPool

from shared.contracts import ActivityProposal, ItemDecision, Plan, PlannerProfile, PlanStatus

from .clock import is_expired

DEFAULT_DATABASE_URL = "sqlite:///cognipath_dev.db"


class ProposalStatus(str, Enum):
    ACTIVE = "active"  # can be planned
    REJECTED = "rejected"  # the user said no; never planned again unless the agent changes it
    WITHDRAWN = "withdrawn"  # the agent took it back (event cancelled, job closed)
    EXPIRED = "expired"  # its time has passed (event over, deadline gone); planned never again


PLANNER_SCHEMA = "planner"
SHARED_SCHEMA = "shared"


class Base(DeclarativeBase):
    # Index names use the table name only ("ix_proposals_status"). The default would include the
    # schema ("ix_planner_proposals_status"), which clashes on SQLite with indexes left over from
    # the old planner_* tables in an existing cognipath_dev.db (SQLite index names are global).
    metadata = MetaData(schema=PLANNER_SCHEMA, naming_convention={"ix": "ix_%(table_name)s_%(column_0_name)s"})


class UserRow(Base):
    """shared.users: common to all agents. The Planner only needs user_id to exist.

    Same columns as the Career Agent's db/schema.sql, so whichever agent creates the
    table first, the others can still write to it.
    """

    __tablename__ = "users"
    __table_args__ = {"schema": SHARED_SCHEMA}

    user_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    email: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


SHARED_USER_COLUMNS = {"name": "TEXT", "email": "TEXT"}


def _now() -> datetime:
    return datetime.now()


class ProfileRow(Base):
    __tablename__ = "profiles"

    user_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    data: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)


class ProposalRow(Base):
    __tablename__ = "proposals"

    user_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    proposal_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    source_agent: Mapped[str] = mapped_column(String(20), index=True)
    status: Mapped[str] = mapped_column(String(20), default=ProposalStatus.ACTIVE.value, index=True)
    data: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)


class PlanRow(Base):
    __tablename__ = "plans"

    plan_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    run_id: Mapped[str] = mapped_column(String(200), index=True)
    user_id: Mapped[str] = mapped_column(String(100), index=True)
    mode: Mapped[str] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(20), index=True)
    data: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)


class DecisionRow(Base):
    __tablename__ = "decisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    plan_id: Mapped[str] = mapped_column(ForeignKey(f"{PLANNER_SCHEMA}.plans.plan_id"), index=True)
    item_id: Mapped[str] = mapped_column(String(250))
    proposal_id: Mapped[str] = mapped_column(String(200))
    decision: Mapped[str] = mapped_column(String(20))
    decided_at: Mapped[datetime] = mapped_column(DateTime, default=_now)


class ScheduledActivityRow(Base):
    """One accepted session in the user's calendar (rebuilt whenever the user decides)."""

    __tablename__ = "scheduled_activities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(100), index=True)
    plan_id: Mapped[str] = mapped_column(String(200))
    proposal_id: Mapped[str] = mapped_column(String(200))
    title: Mapped[str] = mapped_column(String(300))
    source_agents: Mapped[str] = mapped_column(String(60))
    start: Mapped[datetime] = mapped_column(DateTime)
    end: Mapped[datetime] = mapped_column(DateTime)


# plans the user can still act on, newest first
_LIVE = (PlanStatus.DRAFT.value, PlanStatus.PARTIAL.value, PlanStatus.APPROVED.value)


class PlannerStore:
    def __init__(self, url: str = DEFAULT_DATABASE_URL):
        kwargs: dict = {}
        if url.startswith("sqlite"):
            kwargs["connect_args"] = {"check_same_thread": False}
            if ":memory:" in url or url in ("sqlite://", "sqlite+pysqlite://"):
                kwargs["poolclass"] = StaticPool  # one shared in-memory database
        engine = create_engine(url, **kwargs)
        self.is_postgres = engine.dialect.name == "postgresql"
        if self.is_postgres:
            with engine.begin() as conn:
                for schema in (SHARED_SCHEMA, PLANNER_SCHEMA):
                    conn.execute(text(f"CREATE SCHEMA IF NOT EXISTS {schema}"))
        else:  # no schemas on SQLite: plain table names
            engine = engine.execution_options(schema_translate_map={PLANNER_SCHEMA: None, SHARED_SCHEMA: None})
        self.engine = engine
        self._session = sessionmaker(self.engine, expire_on_commit=False)
        Base.metadata.create_all(self.engine)
        self._add_missing_user_columns()

    def _add_missing_user_columns(self) -> None:
        """A shared.users made by an older Planner has no name/email: add them (other agents write them)."""
        with self.engine.begin() as conn:
            have = {
                c["name"]
                for c in inspect(conn).get_columns("users", schema=None if not self.is_postgres else SHARED_SCHEMA)
            }
            for col, sql_type in SHARED_USER_COLUMNS.items():
                if col not in have:
                    table = f"{SHARED_SCHEMA}.users" if self.is_postgres else "users"
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {sql_type}"))

    @classmethod
    def from_env(cls) -> "PlannerStore":
        return cls(os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL))

    def drop_all(self) -> None:
        """Delete every planner table (tests only). shared.users is left alone."""
        Base.metadata.drop_all(
            self.engine, tables=[t for t in Base.metadata.sorted_tables if t.schema != SHARED_SCHEMA]
        )

    def _ensure_users(self, s, user_ids: Iterable[str]) -> None:
        ids = sorted(set(user_ids))
        if not ids:
            return
        insert = pg_insert if self.is_postgres else sqlite_insert
        stmt = insert(UserRow).values([{"user_id": u} for u in ids]).on_conflict_do_nothing(index_elements=["user_id"])
        s.execute(stmt)

    def users(self) -> list[str]:
        with self._session() as s:
            return list(s.scalars(select(UserRow.user_id).order_by(UserRow.user_id)).all())

    # ---- profiles
    def save_profile(self, profile: PlannerProfile) -> None:
        with self._session.begin() as s:
            self._ensure_users(s, [profile.user_id])
            s.merge(ProfileRow(user_id=profile.user_id, data=profile.model_dump(mode="json")))

    def get_profile(self, user_id: str) -> Optional[PlannerProfile]:
        with self._session() as s:
            row = s.get(ProfileRow, user_id)
            return PlannerProfile.model_validate(row.data) if row else None

    # ---- proposals
    def upsert_proposals(self, proposals: Iterable[ActivityProposal]) -> int:
        """Insert new proposals or update existing ones.

        A withdrawn or expired proposal sent again becomes active (the agent may
        have moved it to a new time); a proposal the user rejected stays rejected.
        """
        n = 0
        proposals = list(proposals)
        with self._session.begin() as s:
            self._ensure_users(s, [p.user_id for p in proposals])
            for p in proposals:
                row = s.get(ProposalRow, (p.user_id, p.proposal_id))
                data = p.model_dump(mode="json")
                if row is None:
                    s.add(
                        ProposalRow(
                            user_id=p.user_id, proposal_id=p.proposal_id, source_agent=p.source_agent.value, data=data
                        )
                    )
                else:
                    row.data = data
                    row.source_agent = p.source_agent.value
                    if row.status in (ProposalStatus.WITHDRAWN.value, ProposalStatus.EXPIRED.value):
                        row.status = ProposalStatus.ACTIVE.value
                n += 1
        return n

    def list_proposals(
        self, user_id: Optional[str] = None, statuses: Iterable[ProposalStatus] = (ProposalStatus.ACTIVE,)
    ) -> list[ActivityProposal]:
        wanted = [st.value for st in statuses]
        with self._session() as s:
            q = select(ProposalRow).where(ProposalRow.status.in_(wanted))
            if user_id is not None:
                q = q.where(ProposalRow.user_id == user_id)
            rows = s.scalars(q.order_by(ProposalRow.created_at, ProposalRow.proposal_id)).all()
            return [ActivityProposal.model_validate(r.data) for r in rows]

    def expire_proposals(self, at: datetime, user_id: Optional[str] = None) -> list[str]:
        """Mark active proposals whose time has passed as expired; returns their proposal_ids."""
        expired = []
        with self._session.begin() as s:
            q = select(ProposalRow).where(ProposalRow.status == ProposalStatus.ACTIVE.value)
            if user_id is not None:
                q = q.where(ProposalRow.user_id == user_id)
            for row in s.scalars(q):
                if is_expired(ActivityProposal.model_validate(row.data), at):
                    row.status = ProposalStatus.EXPIRED.value
                    expired.append(row.proposal_id)
        return expired

    def proposal_status(self, user_id: str, proposal_id: str) -> Optional[ProposalStatus]:
        with self._session() as s:
            row = s.get(ProposalRow, (user_id, proposal_id))
            return ProposalStatus(row.status) if row else None

    def set_proposal_status(self, user_id: str, proposal_id: str, status: ProposalStatus) -> bool:
        with self._session.begin() as s:
            row = s.get(ProposalRow, (user_id, proposal_id))
            if row is None:
                return False
            row.status = status.value
            return True

    # ---- plans
    def save_plans(self, plans: Iterable[Plan]) -> None:
        with self._session.begin() as s:
            for plan in plans:
                s.merge(
                    PlanRow(
                        plan_id=plan.plan_id,
                        run_id=plan.run_id or plan.plan_id,
                        user_id=plan.user_id,
                        mode=plan.mode,
                        status=plan.status.value,
                        data=plan.model_dump(mode="json"),
                    )
                )

    def get_plan(self, plan_id: str) -> Optional[Plan]:
        with self._session() as s:
            row = s.get(PlanRow, plan_id)
            return Plan.model_validate(row.data) if row else None

    def plans_in_run(self, run_id: str) -> list[Plan]:
        with self._session() as s:
            rows = s.scalars(select(PlanRow).where(PlanRow.run_id == run_id).order_by(PlanRow.plan_id)).all()
            return [Plan.model_validate(r.data) for r in rows]

    def current_plan(self, user_id: str) -> Optional[Plan]:
        """The plan the user is working with: newest plan with accepted items, else newest draft."""
        with self._session() as s:
            q = select(PlanRow).where(PlanRow.user_id == user_id, PlanRow.status.in_(_LIVE))
            rows = s.scalars(q.order_by(PlanRow.created_at.desc())).all()
            chosen = [r for r in rows if r.status != PlanStatus.DRAFT.value]
            if not chosen and rows:  # only drafts: the newest run's balanced plan is the starting point
                newest = [r for r in rows if r.run_id == rows[0].run_id]
                chosen = [r for r in newest if r.mode == "balanced"] or newest
            row = (chosen or rows or [None])[0]
            return Plan.model_validate(row.data) if row else None

    def record_decisions(self, plan: Plan, decisions: Iterable[tuple[str, str, ItemDecision]]) -> None:
        """Save the updated plan, log (item_id, proposal_id, decision) rows, rebuild scheduled_activities."""
        self.save_plans([plan])
        with self._session.begin() as s:
            for item_id, proposal_id, decision in decisions:
                s.add(
                    DecisionRow(plan_id=plan.plan_id, item_id=item_id, proposal_id=proposal_id, decision=decision.value)
                )
            s.execute(delete(ScheduledActivityRow).where(ScheduledActivityRow.user_id == plan.user_id))
            for item in plan.items:
                if item.decision != ItemDecision.ACCEPTED:
                    continue
                for sess in item.sessions:
                    s.add(
                        ScheduledActivityRow(
                            user_id=plan.user_id,
                            plan_id=plan.plan_id,
                            proposal_id=item.proposal_id,
                            title=item.title,
                            source_agents="+".join(item.source_agents),
                            start=sess.start,
                            end=sess.end,
                        )
                    )

    def scheduled(self, user_id: str) -> list[dict]:
        """The user's accepted sessions, in time order."""
        with self._session() as s:
            q = select(ScheduledActivityRow).where(ScheduledActivityRow.user_id == user_id)
            rows = s.scalars(q.order_by(ScheduledActivityRow.start)).all()
            return [
                {
                    "proposal_id": r.proposal_id,
                    "plan_id": r.plan_id,
                    "title": r.title,
                    "source_agents": r.source_agents.split("+"),
                    "start": r.start,
                    "end": r.end,
                }
                for r in rows
            ]

    def delete_user(self, user_id: str) -> None:
        """Remove everything stored for one user (demo reset)."""
        with self._session.begin() as s:
            plan_ids = s.scalars(select(PlanRow.plan_id).where(PlanRow.user_id == user_id)).all()
            if plan_ids:
                s.execute(delete(DecisionRow).where(DecisionRow.plan_id.in_(plan_ids)))
            s.execute(delete(ScheduledActivityRow).where(ScheduledActivityRow.user_id == user_id))
            s.execute(delete(PlanRow).where(PlanRow.user_id == user_id))
            s.execute(delete(ProposalRow).where(ProposalRow.user_id == user_id))
            s.execute(delete(ProfileRow).where(ProfileRow.user_id == user_id))

    def decision_log(self, plan_id: str) -> list[tuple[str, str]]:
        with self._session() as s:
            rows = s.scalars(select(DecisionRow).where(DecisionRow.plan_id == plan_id).order_by(DecisionRow.id)).all()
            return [(r.item_id, r.decision) for r in rows]
