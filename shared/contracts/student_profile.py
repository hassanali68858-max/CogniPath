"""The shared student profile: asked once at onboarding, read by every agent.

Stored in ``shared.student_profiles`` (see backend/accounts.py). Agents read it before they suggest anything:

  1. Eligibility (hard filter): drop what the student cannot use (wrong degree level, a language
     they do not speak, too far, too expensive, no consent).
  2. Preferences (scores): score study / career / social for what is left, with a reason that
     names the profile field it matched.

The Planner's own availability settings (day hours, daily limit) are kept in sync from
``availability`` when the profile is saved, so the student enters them only once.
"""

from __future__ import annotations

from datetime import time
from enum import Enum
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class DegreeLevel(str, Enum):
    BACHELOR = "bachelor"
    MASTER = "master"
    DOCTORAL = "doctoral"
    OTHER = "other"


class Studies(BaseModel):
    model_config = ConfigDict(extra="forbid")

    degree_level: Optional[DegreeLevel] = None
    programme: str = ""
    university: str = ""
    expected_graduation: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}$", description="YYYY-MM")
    current_courses: list[str] = Field(default_factory=list, description="Course codes, e.g. TIES4570")


class CareerGoals(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_roles: list[str] = Field(default_factory=list, description="e.g. 'AI engineer'")
    countries: list[str] = Field(default_factory=list, description="ISO 3166 codes where the student would work")
    skills: list[str] = Field(default_factory=list, description="Skills the student already has")


class Availability(BaseModel):
    """Copied into the Planner's profile whenever the shared profile is saved."""

    model_config = ConfigDict(extra="forbid")

    day_start: time = time(9, 0)
    day_end: time = time(22, 0)
    evening_after: time = time(20, 0)
    daily_cap_min: int = Field(180, ge=30, le=720)
    free_weekdays: list[int] = Field(default_factory=list, description="0=Mon ... 6=Sun")


class Consents(BaseModel):
    """Privacy choices. Every agent must respect them before it reads or uses the matching data."""

    model_config = ConfigDict(extra="forbid")

    personalised_suggestions: bool = True  # agents may use this profile to tailor suggestions
    email_events: bool = False  # the Event Agent may read the student's emails for events
    calendar_import: bool = False  # lectures and shifts may be imported from a calendar


class StudentProfile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: str
    display_name: str = ""
    city: str = ""
    country: str = "FI"
    languages: list[str] = Field(default_factory=lambda: ["en"], description="ISO 639-1 codes the student speaks")
    studies: Studies = Field(default_factory=Studies)
    career: CareerGoals = Field(default_factory=CareerGoals)
    interests: list[str] = Field(default_factory=list, description="Free tags: 'music', 'sports', 'startups' ...")
    max_event_price_eur: Optional[float] = Field(None, ge=0, description="None = no limit")
    max_travel_km: Optional[int] = Field(None, ge=0, description="None = no limit")
    availability: Availability = Field(default_factory=Availability)
    consents: Consents = Field(default_factory=Consents)
    onboarded: bool = False
