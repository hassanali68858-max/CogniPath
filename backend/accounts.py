"""Accounts and the shared student profile.

  shared.accounts           one row per student who signed up: email, name, password hash
  shared.student_profiles   one row per student: the StudentProfile (shared/contracts/student_profile.py)

The frontend (Auth.js) calls ``/accounts`` and ``/accounts/login`` from the server only, through the
service token. The user id is made here at sign-up and is what every agent uses from then on.
"""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import uuid
from datetime import datetime
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import JSON, DateTime, MetaData, String, select
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from agents.planner_agent.api import Store
from agents.planner_agent.store import SHARED_SCHEMA, PlannerStore, UserRow
from shared.contracts import Availability, PlannerProfile, StudentProfile


class SharedBase(DeclarativeBase):
    metadata = MetaData(schema=SHARED_SCHEMA)


def _now() -> datetime:
    return datetime.now()


class AccountRow(SharedBase):
    __tablename__ = "accounts"

    user_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(200), default="")
    password_hash: Mapped[str] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)


class SharedProfileRow(SharedBase):
    # not "profiles": SQLite has no schemas, so that name would collide with planner.profiles
    __tablename__ = "student_profiles"

    user_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    data: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)


# ---------------------------------------------------------------- passwords (standard library only)
_N, _R, _P = 2**14, 8, 1


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P)
    return f"scrypt${_N}${_R}${_P}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, digest = stored.split("$")
        candidate = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(candidate, bytes.fromhex(digest))


_DUMMY_HASH = hash_password("not-a-real-password")  # so unknown emails take as long as wrong passwords


# ---------------------------------------------------------------- storage
class AccountStore:
    def __init__(self, store: PlannerStore):
        self.planner = store
        SharedBase.metadata.create_all(store.engine)
        self._session = sessionmaker(store.engine, expire_on_commit=False)

    def create(self, email: str, name: str, password: str) -> Optional[AccountRow]:
        with self._session.begin() as s:
            if s.scalar(select(AccountRow).where(AccountRow.email == email)):
                return None
            row = AccountRow(
                user_id=f"u_{uuid.uuid4().hex[:12]}", email=email, name=name, password_hash=hash_password(password)
            )
            s.add(row)
            s.merge(UserRow(user_id=row.user_id))  # shared.users: the id every agent knows
            return row

    def by_email(self, email: str) -> Optional[AccountRow]:
        with self._session() as s:
            return s.scalar(select(AccountRow).where(AccountRow.email == email))

    def by_id(self, user_id: str) -> Optional[AccountRow]:
        with self._session() as s:
            return s.get(AccountRow, user_id)

    def get_profile(self, user_id: str) -> Optional[StudentProfile]:
        with self._session() as s:
            row = s.get(SharedProfileRow, user_id)
            return StudentProfile.model_validate(row.data) if row else None

    def with_planner_hours(self, profile: StudentProfile) -> StudentProfile:
        """Hours and days off are kept in the Planner's profile, so the About you page and the
        settings page can never disagree: whatever the Planner has is what the student sees."""
        planner = self.planner.get_profile(profile.user_id)
        if planner is None:
            return profile
        hours = Availability(
            day_start=planner.day_start,
            day_end=planner.day_end,
            evening_after=planner.evening_after,
            daily_cap_min=planner.daily_cap_min,
            free_weekdays=planner.free_weekdays,
        )
        return profile.model_copy(update={"availability": hours})

    def save_profile(self, profile: StudentProfile) -> None:
        with self._session.begin() as s:
            s.merge(UserRow(user_id=profile.user_id))
            s.merge(SharedProfileRow(user_id=profile.user_id, data=profile.model_dump(mode="json")))
        # one place for the student to enter their time: copy it into the Planner's profile
        planner = self.planner.get_profile(profile.user_id) or PlannerProfile(user_id=profile.user_id)
        a = profile.availability
        self.planner.save_profile(
            planner.model_copy(
                update={
                    "day_start": a.day_start,
                    "day_end": a.day_end,
                    "evening_after": a.evening_after,
                    "daily_cap_min": a.daily_cap_min,
                    "free_weekdays": a.free_weekdays,
                }
            )
        )


_stores: dict[int, AccountStore] = {}


def get_accounts(store: Store) -> AccountStore:
    key = id(store.engine)
    if key not in _stores:
        _stores[key] = AccountStore(store)
    return _stores[key]


Accounts = Annotated[AccountStore, Depends(get_accounts)]

# ---------------------------------------------------------------- API
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class SignUp(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=200)
    name: str = Field("", max_length=200)


class Login(BaseModel):
    email: str
    password: str


class AccountOut(BaseModel):
    user_id: str
    email: str
    name: str
    onboarded: bool = False


router = APIRouter(tags=["accounts"])


@router.post("/accounts", status_code=201)
def sign_up(body: SignUp, accounts: Accounts) -> AccountOut:
    email = body.email.strip().lower()
    if not _EMAIL.match(email):
        raise HTTPException(422, "Enter a valid email address.")
    row = accounts.create(email, body.name.strip(), body.password)
    if row is None:
        raise HTTPException(409, "An account with this email already exists.")
    return AccountOut(user_id=row.user_id, email=row.email, name=row.name)


@router.post("/accounts/login")
def login(body: Login, accounts: Accounts) -> AccountOut:
    row = accounts.by_email(body.email.strip().lower())
    ok = verify_password(body.password, row.password_hash if row else _DUMMY_HASH)
    if not row or not ok:
        raise HTTPException(401, "Wrong email or password.")
    profile = accounts.get_profile(row.user_id)
    onboarded = bool(profile and profile.onboarded)
    return AccountOut(user_id=row.user_id, email=row.email, name=row.name, onboarded=onboarded)


@router.get("/shared/profiles/{user_id}")
def get_shared_profile(user_id: str, accounts: Accounts) -> StudentProfile:
    """The stored profile, or an empty one (onboarded = false) for a student who has not filled it in yet."""
    profile = accounts.get_profile(user_id)
    if profile is None:
        account = accounts.by_id(user_id)
        profile = StudentProfile(user_id=user_id, display_name=account.name if account else "")
    return accounts.with_planner_hours(profile)


@router.put("/shared/profiles/{user_id}")
def put_shared_profile(user_id: str, profile: StudentProfile, accounts: Accounts) -> StudentProfile:
    if profile.user_id != user_id:
        raise HTTPException(422, "user_id in the path and body differ")
    accounts.save_profile(profile)
    return profile
