import pytest
from fastapi.testclient import TestClient

from agents.planner_agent.store import PlannerStore, ProposalStatus
from agents.tutor_agent.quiz import Question, Quiz
from backend.main import build_app
from backend.tutor import planner_decisions, question_generator
from backend.tutor_store import MAX_OPEN_QUIZZES_PER_STUDENT, TutorStore

PARAMS = {"today": "2026-11-02", "days": 14}
NEW_USER = "u_0123456789ab"
SETUP = {
    "programme_id": "msc-cognitive-computing-demo",
    "study_start": "2026-09-01",
    "completed": [{"code": "COG1001", "grade": 4}],
    "planned": ["COG2100"],
    "credits_so_far": 20.0,
}


@pytest.fixture
def store():
    return PlannerStore("sqlite://")


@pytest.fixture
def client(store):
    app = build_app()
    app.state.store = store
    generator = KnownAnswerGenerator()
    app.dependency_overrides[question_generator] = lambda: generator
    with TestClient(app) as c:
        yield c


def _tutor_ids(store, status=ProposalStatus.ACTIVE):
    return {p.proposal_id for p in store.list_proposals("student001", statuses=[status]) if p.source_agent == "tutor"}


def test_report_returns_progress_forums_and_proposals(client):
    r = client.get("/tutor/student001/report", params=PARAMS)
    assert r.status_code == 200
    body = r.json()
    assert body["progress"]["status"] == "at_risk"
    assert body["forums"] and body["proposals"] and body["opportunities"]
    assert _level(body, "sorting") == "weak" and _level(body, "owl") == "untested"


def test_unknown_student_is_404(client):
    assert client.get("/tutor/nobody/report", params=PARAMS).status_code == 404


def test_the_catalog_source_is_the_seed_data_by_default(client):
    r = client.get("/tutor/catalog/source")
    assert r.status_code == 200
    assert r.json() == {"source": "seed", "url": None, "linked": {}, "unavailable": []}


def test_upcoming_courses_list_courses_not_taken_yet(client):
    r = client.get("/tutor/student001/courses", params={"today": PARAMS["today"]})
    assert r.status_code == 200
    codes = [c["code"] for c in r.json()]
    assert codes and "COG1100" not in codes  # completed
    assert all(not c["from_sisu"] for c in r.json())


def test_upcoming_courses_never_show_a_registration_that_has_closed(client):
    today = "2026-12-13"
    r = client.get("/tutor/student001/courses", params={"today": today})
    assert r.json() and all(c["registration_deadline"] >= today for c in r.json())


def test_proposals_are_stored_for_the_planner(client, store):
    r = client.post("/tutor/student001/proposals", params=PARAMS)
    assert r.status_code == 201 and r.json()["stored"] == 21
    assert "tut-quiz-sorting" in _tutor_ids(store)


def test_rerun_withdraws_proposals_the_agent_no_longer_makes(client, store):
    client.post("/tutor/student001/proposals", params=PARAMS)
    # By 20 Dec registrations have closed and the Algorithms exam is over.
    r = client.post("/tutor/student001/proposals", params={"today": "2026-12-20", "days": 14})
    withdrawn = set(r.json()["withdrawn"])
    assert {"tut-register-cog2100", "tut-quiz-sorting"} <= withdrawn
    assert withdrawn == _tutor_ids(store, ProposalStatus.WITHDRAWN)
    assert "tut-quiz-rdf" in _tutor_ids(store)  # TIES4570 has no exam, so its quizzes stay


def test_quiz_hides_the_answers(client):
    quiz = _new_quiz(client, "sorting", questions=3)
    assert len(quiz["questions"]) == 3
    assert set(quiz["questions"][0]) == {"prompt", "options"}


def test_quiz_on_unknown_topic_is_404(client):
    r = client.post("/tutor/student001/quizzes", json={"topic_id": "nothing"})
    assert r.status_code == 404


def test_wrong_number_of_answers_is_422(client):
    quiz = _new_quiz(client, "sorting", questions=3)
    assert _answer(client, quiz, [RIGHT]).status_code == 422


def test_a_quiz_is_graded_once_and_only_for_its_student(client):
    quiz = _new_quiz(client, "sorting")
    other = client.post(f"/tutor/student002/quizzes/{quiz['quiz_id']}/answers", json={"answers": [RIGHT] * 5})
    assert other.status_code == 404
    assert _answer(client, quiz, [RIGHT] * 5).status_code == 200
    assert _answer(client, quiz, [RIGHT] * 5).status_code == 404


def test_a_good_quiz_makes_the_topic_strong_and_schedules_a_refresh(client, store):
    client.post("/tutor/student001/proposals", params=PARAMS)
    quiz = _new_quiz(client, "sorting")

    result = _answer(client, quiz, [RIGHT] * len(quiz["questions"])).json()

    assert result["correct"] == result["total"]
    assert result["mastery_after"] > result["mastery_before"]
    report = client.get("/tutor/student001/report", params=PARAMS).json()
    assert _level(report, "sorting") == "strong"
    refresh = next(p for p in report["proposals"] if p["proposal_id"] == "tut-quiz-sorting")
    assert refresh["window"]["earliest"] == "2026-11-05"  # passed the 29 Oct and today's quiz: a 3-day gap
    withdrawn = client.post("/tutor/student001/proposals", params=PARAMS).json()["withdrawn"]
    assert "tut-review-sorting" in withdrawn


def test_quiz_results_are_kept_in_the_database(client, store):
    quiz = _new_quiz(client, "sorting")
    _answer(client, quiz, [RIGHT] * 5)

    attempts = TutorStore(store).quiz_attempts("student001")  # a new store object, as after a restart

    assert [(a.topic_id, a.correct, a.total) for a in attempts] == [("sorting", 5, 5)]


def test_only_the_newest_open_quizzes_are_kept(store):
    tutor = TutorStore(store)
    quiz = Quiz(
        topic_id="sorting", questions=[Question(topic_id="sorting", prompt="Q", options=["a", "b"], answer_index=0)]
    )
    first = tutor.add_open_quiz("student001", quiz)
    newest = [tutor.add_open_quiz("student001", quiz) for _ in range(MAX_OPEN_QUIZZES_PER_STUDENT)]

    assert tutor.take_open_quiz("student001", first) is None
    assert tutor.take_open_quiz("student001", newest[0]) == quiz


def test_a_new_student_sets_up_their_studies_and_gets_a_report(client):
    assert client.get(f"/tutor/{NEW_USER}/report", params=PARAMS).status_code == 404
    assert client.get(f"/tutor/{NEW_USER}/studies").status_code == 404
    shared = {"user_id": NEW_USER, "interests": ["Knowledge graphs"], "studies": {"current_courses": ["TIES4570"]}}
    assert client.put(f"/shared/profiles/{NEW_USER}", json=shared).status_code == 200

    assert client.put(f"/tutor/{NEW_USER}/studies", json=SETUP).status_code == 200

    assert client.get(f"/tutor/{NEW_USER}/studies").json() == SETUP
    report = client.get(f"/tutor/{NEW_USER}/report", params=PARAMS)
    assert report.status_code == 200
    assert report.json()["progress"]["completed_credits"] == 20
    assert any("knowledge graphs" in p["reason"] for p in report.json()["proposals"])


def test_a_setup_for_a_programme_no_longer_offered_must_be_made_again(client, monkeypatch):
    assert client.put(f"/tutor/{NEW_USER}/studies", json=SETUP).status_code == 200
    monkeypatch.setattr("backend.tutor._offered_programmes", lambda: [])

    assert client.get(f"/tutor/{NEW_USER}/studies").status_code == 404
    assert client.get(f"/tutor/{NEW_USER}/report", params=PARAMS).status_code == 404
    assert client.put(f"/tutor/{NEW_USER}/studies", json=SETUP).status_code == 422


def test_a_study_setup_with_unknown_courses_is_422(client):
    r = client.put(f"/tutor/{NEW_USER}/studies", json={**SETUP, "planned": ["NOPE1"]})
    assert r.status_code == 422 and "NOPE1" in r.json()["detail"]


def test_catalog_options_list_programmes_and_courses(client):
    body = client.get("/tutor/catalog/options", params={"level": "master"}).json()
    [programme] = body["programmes"]
    assert (programme["id"], programme["total_credits"]) == ("msc-cognitive-computing-demo", 120)
    assert {"code": "COG1001", "label": "COG1001 Programming Fundamentals", "credits": 5.0} in body["courses"]


def test_an_unknown_programme_has_no_options(client):
    assert client.get("/tutor/catalog/options", params={"programme_id": "sisu-nope"}).status_code == 422


def test_rejections_in_the_planner_reach_the_tutor(client, store):
    client.post("/tutor/student001/proposals", params=PARAMS)
    store.set_proposal_status("student001", "tut-apply-kg-summer-2027", ProposalStatus.REJECTED)

    assert planner_decisions(store, "student001").rejected == {"tut-apply-kg-summer-2027"}


RIGHT = 0  # KnownAnswerGenerator always puts the right answer first


class KnownAnswerGenerator:
    def generate(self, topic, distractors, count):
        return [
            Question(topic_id=topic.id, prompt=f"Question {n}", options=["right", "wrong"], answer_index=RIGHT)
            for n in range(count)
        ]


def _new_quiz(client, topic_id, questions=5):
    r = client.post("/tutor/student001/quizzes", json={"topic_id": topic_id, "questions": questions})
    assert r.status_code == 201
    return r.json()


def _answer(client, quiz, answers):
    url = f"/tutor/student001/quizzes/{quiz['quiz_id']}/answers"
    return client.post(url, params={"today": "2026-11-02"}, json={"answers": answers})


def _level(report, topic_id):
    return next(t["level"] for t in report["topics"] if t["topic_id"] == topic_id)
