from agents.tutor_agent.course_opportunity import recommend_opportunities
from agents.tutor_agent.course_opportunity.decisions import interest_match
from agents.tutor_agent.student import PlannerDecisions


def _with_decisions(student, accepted=(), rejected=()):
    return student.model_copy(update={"decisions": PlannerDecisions(accepted=set(accepted), rejected=set(rejected))})


def _ids(proposals):
    return {p.proposal_id for p in proposals}


def test_tags_of_accepted_suggestions_count_as_interests(student, catalog):
    assert interest_match(["robotics"], student, catalog) == (0.0, [])

    liked = _with_decisions(student, accepted=["tut-apply-robotics-summer-2027"])

    assert interest_match(["robotics"], liked, catalog) == (0.6, ["is like suggestions you accepted (robotics)"])


def test_a_kind_rejected_twice_is_not_suggested_again(student, context):
    assert "tut-apply-kg-summer-2027" in _ids(recommend_opportunities(student, context))
    rejected = ["tut-apply-robotics-summer-2027", "tut-apply-ds-summer-closed"]

    ids = _ids(recommend_opportunities(_with_decisions(student, rejected=rejected), context))

    assert "tut-apply-kg-summer-2027" not in ids
    assert "tut-apply-ml-winter-2027" in ids  # winter schools are another kind


def test_an_accepted_kind_is_never_muted(student, context):
    rejected = ["tut-apply-robotics-summer-2027", "tut-apply-ds-summer-closed"]

    decided = _with_decisions(student, accepted=["tut-apply-kg-summer-2027"], rejected=rejected)

    assert "tut-apply-kg-summer-2027" in _ids(recommend_opportunities(decided, context))
