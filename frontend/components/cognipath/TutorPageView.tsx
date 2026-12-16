'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, GraduationCap, Loader2, MessageSquare, Pencil, Route, Send, BookOpen } from 'lucide-react';

import { useUser } from '@/components/UserProvider';
import { tutorApi, type TopicStatus, type TutorContext, type TutorReport } from '@/lib/cognipath/tutor-api';
import TutorQuizModal from './TutorQuizModal';
import TutorStudySetup from './TutorStudySetup';
import {
  Credits,
  Forums,
  NextCourses,
  Opportunities,
  PracticeTopics,
  StatusPill,
  Warnings,
  fmtDay,
  sendToPlannerAutomatically,
} from './TutorProgressCard';

/** The Tutor page, built like the Career and Event pages: a header, four numbers, then cards in a grid. */
export default function TutorPageView() {
  const { userId } = useUser();
  const [context, setContext] = useState<TutorContext | null>(null);
  const [report, setReport] = useState<TutorReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quizTopic, setQuizTopic] = useState<TopicStatus | null>(null);
  const [quizLength, setQuizLength] = useState(5);
  const [editingStudies, setEditingStudies] = useState(false);
  const [plannerSync, setPlannerSync] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    tutorApi.context(userId).then(setContext, (e: Error) => setError(e.message));
  }, [userId]);

  const load = useCallback(async () => {
    if (!context) return;
    try {
      setReport(await tutorApi.report(context));
      setError(null);
      sendToPlannerAutomatically(context).then(setPlannerSync);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [context]);
  useEffect(() => { load(); }, [load]);

  const closeQuiz = useCallback(() => setQuizTopic(null), []);
  const studiesSaved = useCallback(() => {
    setEditingStudies(false);
    setError(null);
    load();
  }, [load]);
  const needsSetup = error?.startsWith('no Tutor data') ?? false;

  const topicsDue = report ? report.topics.filter((t) => t.level !== 'strong').length : 0;
  const suggestions = report?.proposals.length ?? 0;
  const forums = report?.forums ?? [];
  const opportunities = report?.opportunities ?? [];

  return (
    <>
      <div className="page-head">
        <span className="agent-avatar tutor tutor-hero-icon">
          <GraduationCap size={22} />
        </span>
        <div>
          <span className="eyebrow">Tutor Agent</span>
          <h1>Your studies</h1>
          <p>Credits and pace, next courses, practice quizzes, and schools and exchanges. Suggestions go to your planner automatically.</p>
        </div>
      </div>

      {context && (needsSetup || editingStudies) && (
        <section className="card" aria-label="Set up your studies">
          <div className="card-head">
            <GraduationCap size={18} className="muted" />
            <div className="grow">
              <h2>{editingStudies ? 'Edit your studies' : 'Set up your studies'}</h2>
              <p>The Tutor uses this to check your pace, find your next courses and plan study time.</p>
            </div>
          </div>
          <TutorStudySetup userId={context.userId} onSaved={studiesSaved} onCancel={editingStudies ? () => setEditingStudies(false) : undefined} />
        </section>
      )}

      {error && !needsSetup && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">Could not load the Tutor Agent: {error}</p>}
      {!report && !error && <Loader2 className="mx-auto mt-8 h-6 w-6 animate-spin text-blue-500" aria-label="Loading study progress" />}

      {report && context && !editingStudies && (
        <>
          <div className="tutor-stats">
            <div className="tutor-stat">
              <b>{report.progress.completed_credits}/{report.progress.required_credits}</b>
              <span>Credits done</span>
            </div>
            <div className="tutor-stat accent">
              <b>{report.progress.status === 'at_risk' ? 'At risk' : 'On track'}</b>
              <span>Pace</span>
            </div>
            <div className="tutor-stat">
              <b>{topicsDue}</b>
              <span>Topics to practise</span>
            </div>
            <div className="tutor-stat accent">
              <b>{suggestions}</b>
              <span>Sent to the Planner</span>
            </div>
          </div>

          <div className="grid two">
            <section className="card tutor-flat" aria-label="Study progress">
              <div className="card-head">
                <GraduationCap size={18} className="muted" />
                <div className="grow">
                  <h2>Study progress</h2>
                  <p>{report.progress.programme_name} · as of {fmtDay(context.today)}</p>
                </div>
                <StatusPill atRisk={report.progress.status === 'at_risk'} />
              </div>
              <Warnings report={report} />
              <Credits report={report} />
              <div className="row" style={{ marginTop: 16 }}>
                <button className="btn primary" onClick={() => setEditingStudies(true)}>
                  <Pencil size={16} />
                  Edit studies
                </button>
              </div>
            </section>

            <section className="card tutor-flat" aria-label="Practice quizzes">
              <div className="card-head">
                <BookOpen size={18} className="muted" />
                <div className="grow">
                  <h2>Practice quizzes</h2>
                  <p>Short multiple-choice quizzes on the topics of the courses you take now.</p>
                </div>
              </div>
              <PracticeTopics
                bare
                topics={report.topics}
                context={context}
                userId={context.userId}
                onQuiz={(t, n) => { setQuizLength(n); setQuizTopic(t); }}
                onProfileChanged={load}
              />
            </section>
          </div>

          <section className="card tutor-flat" style={{ marginTop: 16 }} aria-label="Next courses">
            <div className="card-head">
              <Route size={18} className="muted" />
              <div className="grow">
                <h2>Next courses</h2>
                <p>Courses coming up that fit your programme.</p>
              </div>
            </div>
            <NextCourses bare context={context} />
          </section>

          {opportunities.length > 0 && (
            <section className="card tutor-flat" style={{ marginTop: 16 }} aria-label="Schools and exchanges">
              <div className="card-head">
                <CalendarDays size={18} className="muted" />
                <div className="grow">
                  <h2>Schools and exchanges for you</h2>
                  <p>Summer and winter schools from JYU Sisu, and Erasmus+ exchanges from JYU Mobility-Online.</p>
                </div>
              </div>
              <Opportunities bare opportunities={opportunities} />
            </section>
          )}

          <div className="grid two" style={{ marginTop: 16 }}>
            {forums.length > 0 && (
              <section className="card tutor-flat" aria-label="Communities">
                <div className="card-head">
                  <MessageSquare size={18} className="muted" />
                  <div className="grow">
                    <h2>Communities for you</h2>
                    <p>Forums for your courses and interests. The Planner does not schedule these.</p>
                  </div>
                </div>
                <Forums bare forums={forums} />
              </section>
            )}
            <section className="card tutor-flat" aria-label="Send to the Planner">
              <div className="card-head">
                <Send size={18} className="muted" />
                <div className="grow">
                  <h2>Study time in your planner</h2>
                  <p>The Tutor sends its suggestions to the Planner, which decides what fits your week.</p>
                </div>
              </div>
              <p className="text-xs text-slate-600" role="status">{plannerSync ?? 'Sending the suggestions to the Planner…'}</p>
            </section>
          </div>

          {quizTopic && <TutorQuizModal topic={quizTopic} context={context} questions={quizLength} onGraded={load} onClose={closeQuiz} />}
        </>
      )}
    </>
  );
}
