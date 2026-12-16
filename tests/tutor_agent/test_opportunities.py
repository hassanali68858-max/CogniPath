from datetime import date

from agents.tutor_agent.catalog import Opportunity, OpportunityKind, OpportunitySource
from agents.tutor_agent.course_opportunity import match_forums, match_opportunities, recommend_opportunities
from agents.tutor_agent.course_opportunity import opportunities as opportunities_module
from agents.tutor_agent.student import CourseAttainment


def _ids(proposals):
    return {p.proposal_id for p in proposals}


def test_recommends_every_matching_school_and_exchange(student, context):
    proposals = recommend_opportunities(student, context)
    assert _ids(proposals) == {
        "tut-apply-ml-winter-2027",
        "tut-apply-kg-summer-2027",
        "tut-apply-robotics-summer-2027",
        "tut-apply-erasmus-autumn-2027-b",
    }
    summer = next(p for p in proposals if p.proposal_id == "tut-apply-kg-summer-2027")
    assert "matches your interest in AI and knowledge graphs" in summer.reason
    assert summer.window.deadline == date(2026, 12, 22)


def test_opportunities_are_never_scored_as_required(student, context):
    assert all(p.value.study <= 0.6 for p in recommend_opportunities(student, context))


def test_filters_language_deadline_and_credit_requirements(student, context):
    ids = _ids(recommend_opportunities(student, context))
    assert "tut-apply-arch-winter-fi-2027" not in ids  # Finnish only
    assert "tut-apply-ds-summer-closed" not in ids  # deadline passed
    assert "tut-apply-erasmus-autumn-2027-c" not in ids  # needs 60 completed ECTS


def test_exchange_that_blocks_a_needed_course_is_skipped(student, context):
    assert "tut-apply-erasmus-spring-2027-a" not in _ids(recommend_opportunities(student, context))

    # Once COG2400 is done and nothing is planned for spring, the exchange fits.
    research_done = CourseAttainment(code="COG2400", credits=5, completed_on=date(2026, 3, 1))
    free_spring = student.model_copy(update={"planned": [], "completed": [*student.completed, research_done]})
    assert "tut-apply-erasmus-spring-2027-a" in _ids(recommend_opportunities(free_spring, context))


def test_the_report_lists_open_schools_and_exchanges_soonest_deadline_first(student, context):
    links = match_opportunities(student, context)

    assert {link.title for link in links}.isdisjoint(
        {"Talvikoulu: ohjelmistoarkkitehtuuri (demo)", "Data Science Summer School (demo)"}
    )
    assert "Erasmus exchange, autumn 2027: Demo University C" not in {link.title for link in links}
    assert [link.application_deadline for link in links] == sorted(link.application_deadline for link in links)
    assert all(link.source == OpportunitySource.DEMO for link in links)


def test_a_sisu_school_without_dates_is_listed_last_but_not_sent_to_the_planner(student, context):
    undated = Opportunity(
        id="sisu-ai0001",
        kind=OpportunityKind.SUMMER_SCHOOL,
        title="AI Summer School",
        provider="University of Jyväskylä",
        tags=["ai"],
        credits=5,
        source=OpportunitySource.SISU,
    )
    catalog = context.catalog.model_copy(update={"opportunities": [*context.catalog.opportunities, undated]})
    with_school = context.model_copy(update={"catalog": catalog})

    last = match_opportunities(student, with_school)[-1]
    assert (last.title, last.source, last.application_deadline) == ("AI Summer School", OpportunitySource.SISU, None)
    assert last.reason == "Matches your interest in AI, gives 5 ECTS and Sisu has not published its dates yet."
    assert "tut-apply-sisu-ai0001" not in _ids(recommend_opportunities(student, with_school))


def test_an_exchange_of_a_faculty_is_only_open_to_students_of_its_programmes(student, context):
    exchange = _exchange("Department of Biological and Environmental Sciences", "Uni Wien")
    biology = context.catalog.programme(student.programme_id).model_copy(
        update={"organisations": ["Department of Biological and Environmental Science"]}
    )
    other = _with(context, [exchange], biology.model_copy(update={"organisations": ["Faculty of Sport"]}))

    assert "Uni Wien" in {link.title for link in match_opportunities(student, _with(context, [exchange], biology))}
    assert "Uni Wien" not in {link.title for link in match_opportunities(student, other)}
    assert "tut-apply-mo-uni-wien" in _ids(recommend_opportunities(student, _with(context, [exchange], biology)))


def test_only_the_best_fitting_exchanges_are_listed(student, context):
    programme = context.catalog.programme(student.programme_id).model_copy(update={"organisations": ["IT"]})
    exchanges = [_exchange("IT", f"Uni {n}", tags=()) for n in range(8)] + [_exchange("IT", "AI uni")]

    titles = [link.title for link in match_opportunities(student, _with(context, exchanges, programme))]

    assert len([t for t in titles if t.startswith(("Uni", "AI"))]) == opportunities_module.MAX_LISTED_EXCHANGES
    assert "AI uni" in titles


def _exchange(home_unit, title, tags=("ai", "knowledge-graphs")):
    return Opportunity(
        id="mo-" + title.lower().replace(" ", "-"),
        kind=OpportunityKind.ERASMUS,
        title=title,
        provider="Erasmus+",
        tags=list(tags),
        start=date(2027, 8, 1),
        end=date(2028, 7, 31),
        application_deadline=date(2026, 11, 20),
        home_unit=home_unit,
        source=OpportunitySource.MOBILITY_ONLINE,
    )


def _with(context, opportunities, programme):
    catalog = context.catalog.model_copy(update={"opportunities": opportunities, "programmes": [programme]})
    return context.model_copy(update={"catalog": catalog})


def test_forums_are_links_not_proposals(student, context):
    titles = {f.title for f in match_forums(student, context)}
    assert titles == {"AI student community (demo)", "Algorithms course Q&A board (demo)"}
    assert not any("forum" in p.proposal_id for p in recommend_opportunities(student, context))
