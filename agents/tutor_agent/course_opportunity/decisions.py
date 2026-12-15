"""What the Tutor learns from the student's accept and reject decisions in the Planner.

Two rules, so every suggestion stays explainable:
- Tags of accepted course and opportunity suggestions count as interests.
- An opportunity kind (for example summer schools) the student rejected ``MUTE_AFTER_REJECTIONS``
  times, and never accepted, is not suggested again.

The Planner itself never plans a rejected suggestion again, so a single rejection needs no rule here.
"""

from __future__ import annotations

from collections import Counter

from ..catalog import Catalog, OpportunityKind
from ..student import StudentProfile
from .scoring import interest_fit, interest_reason, join_clauses, tag_label

MUTE_AFTER_REJECTIONS = 2


def interest_match(tags: list[str], profile: StudentProfile, catalog: Catalog) -> tuple[float, list[str]]:
    """Interest fit and its reasons, with tags of accepted suggestions counted as interests."""
    liked = liked_tags(profile, catalog)
    fit, matched = interest_fit(tags, [*profile.interests, *liked])
    stated = [t for t in matched if t in profile.interests]
    learned = [t for t in matched if t not in profile.interests]
    reasons = [interest_reason(stated)] if stated else []
    if learned:
        reasons.append("is like suggestions you accepted (" + join_clauses([tag_label(t) for t in learned]) + ")")
    return fit, reasons


def liked_tags(profile: StudentProfile, catalog: Catalog) -> set[str]:
    return {tag for tags in _suggested_tags(profile.decisions.accepted, catalog) for tag in tags}


def muted_kinds(profile: StudentProfile, catalog: Catalog) -> set[OpportunityKind]:
    accepted = _opportunity_kinds(profile.decisions.accepted, catalog)
    rejected = Counter(_opportunity_kinds(profile.decisions.rejected, catalog))
    return {kind for kind, count in rejected.items() if count >= MUTE_AFTER_REJECTIONS and kind not in accepted}


def _suggested_tags(proposal_ids: set[str], catalog: Catalog) -> list[list[str]]:
    opportunities = {f"tut-apply-{o.id}": o.tags for o in catalog.opportunities}
    courses = {f"tut-register-{c.code.lower()}": c.tags for c in catalog.courses}
    return [opportunities.get(pid) or courses.get(pid) or [] for pid in proposal_ids]


def _opportunity_kinds(proposal_ids: set[str], catalog: Catalog) -> list[OpportunityKind]:
    kinds = {f"tut-apply-{o.id}": o.kind for o in catalog.opportunities}
    return [kinds[pid] for pid in proposal_ids if pid in kinds]
