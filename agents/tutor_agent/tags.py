"""Interest tags for live data that has no tags of its own: the words of its name."""

from __future__ import annotations

import re

MIN_TAG_LENGTH = 3


def name_tags(name: str, stop_words: frozenset[str] = frozenset()) -> list[str]:
    words = re.findall(r"\w+", name.lower())
    return sorted({w for w in words if len(w) >= MIN_TAG_LENGTH and w not in stop_words})
