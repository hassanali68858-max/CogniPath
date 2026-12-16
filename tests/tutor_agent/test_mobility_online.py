from datetime import date

import httpx

from agents.tutor_agent.catalog import OpportunityKind, OpportunitySource
from agents.tutor_agent.mobility_online import MobilityOnlineClient, fetch_exchanges

TODAY = date(2026, 12, 16)
SEARCH_PAGE = """
<input name="studj_id_hint" value="ignored">
<select class="progInput required" name="aust_prog_id" id="aust_prog_id">
  <option value="-1">&lt;-- Please select --&gt;</option>
  <option value="1068">Erasmus+</option>
  <option value="3476">Erasmus+ Global</option>
</select>
<select class="progInput required" name="studj_id" id="studj_id">
  <option value="-1">&lt;-- Please select --&gt;</option>
  <option value="6628">2025/2026</option>
  <option value="6630">2027/2028</option>
</select>
"""
HEADER = """<table class="datatable"><thead><tr><th>&nbsp;</th><th>&nbsp;</th><th>Home institution</th>
<th>Host country</th><th>&nbsp;</th><th>Partner institution</th><th>Study field</th><th>Number of free places</th>
</tr></thead><tbody>"""
ROW = """<tr><td><i title="No application possible at the moment. The application period was {period}"
class="moi moi-v3 moi-misc-led"></i></td><td><a href="#"></a></td><td>{home}</td><td><span>{country}</span></td>
<td></td><td><span title="Instruction in English">{partner}</span></td><td>{field}</td><td>2</td></tr>"""
OPEN = "21.01.2027 08:00:00 - 04.02.2027 23:59:00"
CLOSED = "08.12.2026 00:00:00 - 14.12.2026 00:00:00"


def test_destinations_whose_application_has_not_closed_become_erasmus_exchanges():
    exchanges = fetch_exchanges(_portal(), TODAY)

    [exchange] = exchanges
    assert exchange.kind == OpportunityKind.ERASMUS and exchange.source == OpportunitySource.MOBILITY_ONLINE
    assert exchange.title == "Erasmus+ exchange 2027/2028: Universitaet Wien (Information Technology)"
    assert (exchange.location, exchange.home_unit) == ("Austria", "Faculty of Information Technology")
    assert exchange.application_deadline == date(2027, 2, 4)
    assert (exchange.start, exchange.end) == (date(2027, 8, 1), date(2028, 7, 31))
    assert exchange.tags == ["information", "technology"]


def test_the_same_destination_keeps_its_id():
    assert fetch_exchanges(_portal(), TODAY)[0].id == fetch_exchanges(_portal(), TODAY)[0].id


def test_no_exchanges_are_listed_when_the_portal_cannot_be_reached():
    def refuse(request):
        raise httpx.ConnectError("connection refused", request=request)

    assert fetch_exchanges(MobilityOnlineClient(httpx.Client(transport=httpx.MockTransport(refuse))), TODAY) == []


def _portal() -> MobilityOnlineClient:
    def handle(request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            return httpx.Response(200, text=SEARCH_PAGE)
        form = dict(httpx.QueryParams(request.content.decode()))
        assert form["aust_prog_id"] == "1068"
        assert form["studj_id"] == "6630", "only this and later academic years are searched"
        rows = [
            ROW.format(
                period=OPEN,
                home="Faculty of Information Technology",
                country="Austria",
                partner="UNIVERSITAET WIEN",
                field="Information Technology",
            ),
            ROW.format(
                period=CLOSED,
                home="Communication",
                country="Cyprus",
                partner="University of Cyprus",
                field="Communication",
            ),
        ]
        return httpx.Response(200, text=HEADER + "".join(rows) + "</tbody></table>")

    return MobilityOnlineClient(httpx.Client(transport=httpx.MockTransport(handle)))
