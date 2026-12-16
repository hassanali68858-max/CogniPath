"""Erasmus+ exchange destinations from JYU's public Mobility-Online search portal.

The portal needs no login. For each destination it lists the JYU faculty or department whose
students can apply, the host country and university, the study field and the application period.

- It does not list the teaching language. JYU's faculty Erasmus guides say most destinations
  teach exchange students in English, so the Tutor treats every destination as English.
- An exchange can be in either term of its academic year, so its dates are the whole year.

``sisu.catalog_from_env`` loads these when ``TUTOR_CATALOG_SOURCE=sisu``.
"""

from __future__ import annotations

import hashlib
import logging
import re
from collections.abc import Iterator
from datetime import date, datetime
from html.parser import HTMLParser
from typing import Optional

import httpx
from pydantic import BaseModel, ConfigDict

from .catalog import Opportunity, OpportunityKind, OpportunitySource
from .tags import name_tags

PORTAL_URL = "https://www.service4mobility.com/europe/MobilitySearchServlet"
SEARCH_PAGE = f"{PORTAL_URL}?sprache=en&identifier=JYVASKY01"
REQUEST_TIMEOUT_S = 60.0
PROGRAMME_LABEL = "Erasmus+"
# The search form as the portal page fills it for an outgoing JYU student.
SEARCH_FORM = {
    "readNew": "0",
    "org_id": "19",
    "sprache": "en",
    "kz_search": "A",
    "kz_partner_link_type": "0",
    "identifier": "JYVASKY01",
    "showOnlyKzSearch": "0",
    "checkExisting": "true",
    "showGoogleMapsLink": "false",
    "markerClicked": "0",
    "regionClicked": "0",
    "map_action_type": "I",
    "is_show_inst_on_click": "0",
    "submit_by_click": "1",
    "inputBewArt": "0",
    "inputBewPers": "0",
    "allowBewArtBoth": "0",
    "allowBewPersBoth": "0",
    "map_lcd_action_type": "N",
    "inst_id_heim": "110074",
    "kz_bew_art": "OUT",
    "kz_bew_pers": "S",
    "kon_id": "-1",
    "lcd_id": "-1",
}
HOME, COUNTRY, PARTNER, FIELD = "Home institution", "Host country", "Partner institution", "Study field"
APPLICATION_PERIOD = re.compile(r"(\d{2}\.\d{2}\.\d{4}) [\d:]+ - (\d{2}\.\d{2}\.\d{4})")
ACADEMIC_YEAR = re.compile(r"(\d{4})/(\d{4})")
ACADEMIC_YEAR_START_MONTH = 8
FIELD_STOP_WORDS = frozenset({"and", "other", "studies"})

logger = logging.getLogger(__name__)


class Destination(BaseModel):
    model_config = ConfigDict(frozen=True)

    home_unit: str
    country: str
    partner: str
    field: str
    first_year: int  # of the academic year, e.g. 2027 for 2027/2028
    application_end: date


class MobilityOnlineClient:
    def __init__(self, client: httpx.Client) -> None:
        self._client = client

    def destinations(self, today: date) -> list[Destination]:
        """Erasmus+ destinations of this and later academic years whose application has not closed."""
        page = self._get_search_page()
        programme = next(value for value, label in _options(page, "aust_prog_id") if label == PROGRAMME_LABEL)
        first_year = today.year if today.month >= ACADEMIC_YEAR_START_MONTH else today.year - 1
        found = []
        for value, label in _options(page, "studj_id"):
            year = ACADEMIC_YEAR.fullmatch(label)
            if year and int(year.group(1)) >= first_year:
                results = self._search({"aust_prog_id": programme, "studj_id": value})
                found += [d for d in _destinations(results, int(year.group(1))) if d.application_end >= today]
        return found

    def _get_search_page(self) -> str:
        response = self._client.get(SEARCH_PAGE)  # also starts the session the search needs
        response.raise_for_status()
        return response.text

    def _search(self, choices: dict[str, str]) -> str:
        response = self._client.post(PORTAL_URL, data={**SEARCH_FORM, **choices})
        response.raise_for_status()
        return response.text


def fetch_exchanges(client: MobilityOnlineClient, today: date) -> list[Opportunity]:
    try:
        destinations = client.destinations(today)
    except (httpx.HTTPError, StopIteration, ValueError) as err:
        logger.warning("Could not load Erasmus+ destinations from Mobility-Online: %s", err)
        return []
    return [exchange_opportunity(d) for d in destinations]


def exchange_opportunity(destination: Destination) -> Opportunity:
    year = destination.first_year
    key = "|".join([destination.home_unit, destination.partner, destination.field, str(year)])
    return Opportunity(
        id="erasmus-" + hashlib.sha1(key.encode()).hexdigest()[:12],
        kind=OpportunityKind.ERASMUS,
        title=f"Erasmus+ exchange {year}/{year + 1}: {destination.partner} ({destination.field})",
        provider="Erasmus+",
        url=SEARCH_PAGE,
        location=destination.country,
        tags=name_tags(destination.field, FIELD_STOP_WORDS),
        start=date(year, ACADEMIC_YEAR_START_MONTH, 1),
        end=date(year + 1, ACADEMIC_YEAR_START_MONTH - 1, 31),
        application_deadline=destination.application_end,
        home_unit=destination.home_unit,
        source=OpportunitySource.MOBILITY_ONLINE,
    )


def _destinations(results_page: str, first_year: int) -> Iterator[Destination]:
    table = _ResultTable()
    table.feed(results_page)
    for row in table.rows:
        period = APPLICATION_PERIOD.search(row.lamp or "")
        cells = dict(zip(table.headers, row.cells))
        if period is None or not all(cells.get(h) for h in (HOME, COUNTRY, PARTNER, FIELD)):
            continue
        yield Destination(
            home_unit=cells[HOME],
            country=cells[COUNTRY],
            partner=_readable(cells[PARTNER]),
            field=cells[FIELD],
            first_year=first_year,
            application_end=datetime.strptime(period.group(2), "%d.%m.%Y").date(),
        )


def _readable(name: str) -> str:
    """'UNIVERSITAET WIEN' -> 'Universitaet Wien'; mixed-case names stay as they are."""
    return name.title() if name.isupper() else name


def _options(page: str, select_name: str) -> list[tuple[str, str]]:
    select = re.search(rf'<select[^>]*name="{select_name}"[^>]*>(.*?)</select>', page, re.S)
    if select is None:
        raise ValueError(f"the portal page has no {select_name} choice")
    return [(v, label.strip()) for v, label in re.findall(r'<option[^>]*value="([^"]*)"[^>]*>([^<]*)', select.group(1))]


class _Row:
    def __init__(self) -> None:
        self.cells: list[str] = []
        self.lamp: Optional[str] = None  # the application status shown on the row's lamp


class _ResultTable(HTMLParser):
    """The cells of the portal's result table, with the column headers."""

    def __init__(self) -> None:
        super().__init__()
        self.headers: list[str] = []
        self.rows: list[_Row] = []
        self._in_table = self._in_body = False
        self._cell: Optional[list[str]] = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, Optional[str]]]) -> None:
        attributes = dict(attrs)
        if tag == "table" and "datatable" in (attributes.get("class") or ""):
            self._in_table = True
        elif not self._in_table:
            return
        elif tag == "tbody":
            self._in_body = True
        elif tag == "tr" and self._in_body:
            self.rows.append(_Row())
        elif tag in ("td", "th"):
            self._cell = []
        elif tag == "i" and "moi-misc-led" in (attributes.get("class") or "") and self.rows and self._in_body:
            self.rows[-1].lamp = attributes.get("title")

    def handle_endtag(self, tag: str) -> None:
        if not self._in_table or tag not in ("td", "th", "table"):
            return
        if tag == "table":
            self._in_table = self._in_body = False
            return
        text = " ".join("".join(self._cell or []).split())
        self._cell = None
        if tag == "th":
            self.headers.append(text)
        elif self.rows:
            self.rows[-1].cells.append(text)

    def handle_data(self, data: str) -> None:
        if self._cell is not None:
            self._cell.append(data)
