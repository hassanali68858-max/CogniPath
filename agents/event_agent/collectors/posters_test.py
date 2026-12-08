"""Slow poster mode: split a board photo into a 3x3 grid and analyze each tile separately.

Small free-tier models can only return a few events per request, so each tile is sent on its
own and the requests are spaced out to stay inside the provider's per-minute token limit.
Progress and a countdown are logged to the terminal running the API.
"""
import logging
import re
import time
from io import BytesIO

import httpx
from PIL import Image

from ..llm import ModelUnavailable
from ..models import EventCandidate
from .posters import collect_posters

log = logging.getLogger("uvicorn.error")

GRID = 3
OVERLAP = 0.12  # each tile reaches 12% into its neighbours so posters on a cut line stay whole in one tile


def split_tiles(image: bytes, grid: int = GRID, overlap: float = OVERLAP) -> list[bytes]:
    with Image.open(BytesIO(image)) as board:
        width, height = board.size
        tile_w, tile_h = width / grid, height / grid
        pad_w, pad_h = tile_w * overlap, tile_h * overlap
        tiles = []
        for row in range(grid):
            for col in range(grid):
                box = (
                    max(0, int(col * tile_w - pad_w)), max(0, int(row * tile_h - pad_h)),
                    min(width, int((col + 1) * tile_w + pad_w)), min(height, int((row + 1) * tile_h + pad_h)),
                )
                output = BytesIO()
                board.crop(box).save(output, format="JPEG", quality=90)
                tiles.append(output.getvalue())
        return tiles


def _identity(event: EventCandidate) -> tuple[str, str]:
    title = " ".join(re.findall(r"\w+", event.title.casefold()))
    return title, event.start.isoformat() if event.start else ""


def _filled(event: EventCandidate) -> int:
    return sum(1 for value in event.model_dump().values() if value not in (None, "", [], False))


def _countdown(seconds: float, tile: int, total: int, per_tile: float) -> None:
    end = time.monotonic() + seconds
    while (left := end - time.monotonic()) > 0:
        remaining = left + (total - tile) * per_tile
        log.info("[poster slow] waiting %2ds before tile %d/%d | about %d:%02d remaining",
                 round(left), tile + 1, total, int(remaining // 60), int(remaining % 60))
        time.sleep(min(10, left))


def collect_posters_tiled(
    client: httpx.Client, image: bytes, api_key: str, model: str, base_url: str,
    max_output_tokens: int, wait_seconds: float = 60,
) -> tuple[list[EventCandidate], list[dict]]:
    """Return the merged events from all tiles and a status entry per tile."""
    tiles = split_tiles(image)
    total = len(tiles)
    found: dict[tuple[str, str], EventCandidate] = {}
    statuses = []
    call_time = 10.0
    started = time.monotonic()
    log.info("[poster slow] analyzing %d tiles, about %d min", total, round(total * (wait_seconds + call_time) / 60))

    for index, tile in enumerate(tiles, start=1):
        if index > 1:
            _countdown(wait_seconds, index - 1, total, wait_seconds + call_time)
        for attempt in (1, 2):
            sent = time.monotonic()
            try:
                events = collect_posters(client, tile, api_key, model, base_url, max_output_tokens)
            except (ModelUnavailable, httpx.HTTPError, ValueError) as error:
                if "429" in str(error) and attempt == 1:
                    log.info("[poster slow] tile %d/%d rate-limited, retrying after %ds", index, total, wait_seconds)
                    _countdown(wait_seconds, index - 1, total, wait_seconds + call_time)
                    continue
                log.warning("[poster slow] tile %d/%d failed: %s", index, total, error)
                statuses.append({"tile": index, "status": "failed", "error": str(error)})
                break
            call_time = time.monotonic() - sent
            new = 0
            for event in events:
                key = _identity(event)
                if key not in found:
                    new += 1
                if key not in found or _filled(event) > _filled(found[key]):
                    found[key] = event
            log.info("[poster slow] tile %d/%d done: %d events (%d new), %d total so far",
                     index, total, len(events), new, len(found))
            statuses.append({"tile": index, "status": "ok", "events": len(events), "new": new})
            break

    log.info("[poster slow] finished in %d:%02d with %d events",
             *divmod(int(time.monotonic() - started), 60), len(found))
    return list(found.values()), statuses
