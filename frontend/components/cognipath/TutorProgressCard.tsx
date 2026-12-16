'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, BookOpen, CalendarDays, CheckCircle2, ExternalLink, Loader2, RefreshCw, Save, Users } from 'lucide-react';
import {
  tutorApi,
  type CatalogOptions,
  type CatalogSource,
  type ForumLink,
  type OpportunityLink,
  type TopicStatus,
  type TutorContext,
  type TutorReport,
  type UpcomingCourse,
} from '@/lib/cognipath/tutor-api';
import { cn } from '@/lib/cognipath/theme';
import { useUser } from '@/components/UserProvider';
import { api } from '@/lib/api';
import type { StudentProfile } from '@/lib/types';
import TutorQuizModal, { percent } from './TutorQuizModal';
import TutorStudySetup from './TutorStudySetup';

const VISIBLE_TOPICS = 5;
const VISIBLE_COURSES = 4;

export default function TutorProgressCard({ className }: { className?: string }) {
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

  return (
    <section className={cn('rounded-2xl bg-white p-6 ring-1 ring-slate-900/5', className)} aria-label="Study progress">
      <div className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
        <h2 className="font-display text-lg font-semibold text-slate-900">Study progress</h2>
        {report && !editingStudies && <StatusPill atRisk={report.progress.status === 'at_risk'} />}
        {report && !editingStudies && (
          <button onClick={() => setEditingStudies(true)} className="border-0 bg-transparent p-0 text-xs font-semibold text-blue-700 hover:underline">
            Edit studies
          </button>
        )}
      </div>

      {context && (needsSetup || editingStudies) && (
        <TutorStudySetup userId={context.userId} onSaved={studiesSaved} onCancel={editingStudies ? () => setEditingStudies(false) : undefined} />
      )}
      {error && !needsSetup && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">Could not load the Tutor Agent: {error}</p>}
      {!report && !error && <Loader2 className="mx-auto mt-8 h-6 w-6 animate-spin text-blue-500" aria-label="Loading study progress" />}

      {report && context && !editingStudies && (
        <>
          <p className="mt-0.5 text-xs text-slate-500">{report.progress.programme_name} · as of {fmtDay(context.today)}</p>
          <Warnings report={report} />
          <Credits report={report} />
          <NextCourses context={context} />
          <PracticeTopics
            topics={report.topics}
            context={context}
            userId={context.userId}
            onQuiz={(t, n) => { setQuizLength(n); setQuizTopic(t); }}
            onProfileChanged={load}
          />
          <Opportunities opportunities={report.opportunities ?? []} />
          <Forums forums={report.forums ?? []} />
          {plannerSync && <p role="status" className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-600">{plannerSync}</p>}
          {quizTopic && <TutorQuizModal topic={quizTopic} context={context} questions={quizLength} onGraded={load} onClose={closeQuiz} />}
        </>
      )}
    </section>
  );
}

export function StatusPill({ atRisk }: { atRisk: boolean }) {
  return (
    <span className={cn('ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold', atRisk ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-800')}>
      {atRisk ? 'At risk' : 'On track'}
    </span>
  );
}

export function Warnings({ report }: { report: TutorReport }) {
  const { warnings, status } = report.progress;
  if (!warnings.length) return null;
  // The pace warning explains the at-risk status, so it goes first.
  const ordered = [...warnings].sort((a, b) => Number(b.kind === 'behind_pace') - Number(a.kind === 'behind_pace'));
  return (
    <div role="alert" className="mt-4 flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <div className="text-sm">
        <p className="font-semibold text-amber-900">{status === 'at_risk' ? 'Graduation is at risk' : 'Check your study plan'}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-800">
          {ordered.map((w) => <li key={w.message}>{w.message}</li>)}
        </ul>
      </div>
    </div>
  );
}

export function Credits({ report }: { report: TutorReport }) {
  const { modules, completed_credits, required_credits } = report.progress;
  return (
    <div className="mt-4 space-y-3">
      {modules.map((m) => (
        <div key={m.module_id}>
          <div className="flex justify-between text-sm"><span className="font-medium text-slate-800">{m.name}</span><span className="tabular-nums text-slate-600">{m.completed_credits}/{m.required_credits} credits</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-blue-100" role="progressbar" aria-valuenow={m.completed_credits} aria-valuemin={0} aria-valuemax={m.required_credits} aria-label={`${m.name} credits`}>
            <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.min(100, (m.completed_credits / m.required_credits) * 100)}%` }} />
          </div>
        </div>
      ))}
      <p className="text-xs text-slate-500">{completed_credits} of {required_credits} credits complete</p>
    </div>
  );
}

export function NextCourses({ context, bare }: { context: TutorContext; bare?: boolean }) {
  const [source, setSource] = useState<CatalogSource | null>(null);
  const [courses, setCourses] = useState<UpcomingCourse[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([tutorApi.catalogSource(), tutorApi.upcomingCourses(context)]).then(
      ([s, c]) => { setSource(s); setCourses(c); },
      (e: Error) => setError(e.message),
    );
  }, [context]);

  if (error) return <p className="mt-5 text-xs text-red-700">Could not load the next courses: {error}</p>;
  if (!source || !courses) return null;
  return (
    <div className={bare ? '' : 'mt-5 border-t border-slate-100 pt-4'}>
      <div className="flex items-center gap-2">
        {!bare && <h3 className="text-sm font-semibold text-slate-900">Next courses</h3>}
        <SourceBadge source={source} />
      </div>
      {!courses.length && <p className="mt-2 text-sm text-slate-600">No course offerings are published yet.</p>}
      <ul className="mt-2 list-none space-y-2 pl-0">
        {courses.slice(0, VISIBLE_COURSES).map((c) => (
          <li key={c.code} className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800">{c.code} {c.name}</p>
              <p className="text-xs text-slate-500">
                {c.credits} credits · {c.language.toUpperCase()} · {fmtDay(c.start)} – {fmtDay(c.end)}
                {source.source === 'sisu' && !c.from_sisu && ' · demo data'}
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-600">
              <CalendarDays className="h-3.5 w-3.5" /> Register by {fmtDay(c.registration_deadline)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SourceBadge({ source }: { source: CatalogSource }) {
  if (source.source === 'seed') {
    return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">Demo course data</span>;
  }
  return (
    <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-800" title={source.url ?? undefined}>
      Live from JYU Sisu
    </span>
  );
}

type PracticeTopicsProps = {
  topics: TopicStatus[];
  context: TutorContext;
  userId: string;
  onQuiz: (topic: TopicStatus, questions: number) => void;
  onProfileChanged: () => void;
  bare?: boolean; // inside a page card that already has its own title
};

const QUIZ_LENGTHS = [3, 5, 10] as const;

/** Practice quizzes: every topic of the courses the student takes now, weakest first. */
export function PracticeTopics({ topics, context, userId, onQuiz, onProfileChanged, bare }: PracticeTopicsProps) {
  const [showAll, setShowAll] = useState(false);
  const [length, setLength] = useState<number>(5);
  const [profile, setProfile] = useState<StudentProfile | null>(null);

  const loadProfile = useCallback(() => {
    api.getStudentProfile(userId).then(setProfile, () => setProfile(null));
  }, [userId]);
  useEffect(loadProfile, [loadProfile]);

  const ordered = orderTopics(topics, context);
  const visible = showAll ? ordered : ordered.slice(0, VISIBLE_TOPICS);
  const due = ordered.filter((t) => t.level !== 'strong').length;
  const consent = profile?.consents.personalised_suggestions !== false;
  const currentCourses = profile?.studies.current_courses ?? [];

  return (
    <div className={bare ? '' : 'mt-5 border-t border-slate-100 pt-4'} id="practice">
      <div className={cn('flex flex-wrap items-start gap-3', bare ? 'justify-end' : 'justify-between')}>
        {!bare && (
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Practice quizzes</h3>
            <p className="mt-0.5 text-xs text-slate-500">Short multiple-choice quizzes on the topics of the courses you take now.</p>
          </div>
        )}
        {topics.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs text-slate-600" role="group" aria-label="Questions per quiz">
            <span>Questions</span>
            {QUIZ_LENGTHS.map((n) => (
              <button key={n} type="button" aria-pressed={length === n} onClick={() => setLength(n)}
                className={cn('rounded-full border-0 px-2.5 py-1 font-semibold', length === n ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200')}>{n}</button>
            ))}
          </div>
        )}
      </div>

      {topics.length === 0 && (
        !consent ? (
          <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
            Personalised suggestions are switched off in your privacy settings, so the Tutor cannot use your current courses.{' '}
            <Link href="/settings" style={{ color: 'var(--link)' }} className="font-semibold hover:underline">Open Settings</Link> and turn them on to get quizzes.
          </div>
        ) : (
          <CurrentCoursesPicker userId={userId} profile={profile} currentCourses={currentCourses} onSaved={() => { loadProfile(); onProfileChanged(); }} />
        )
      )}

      {topics.length > 0 && (
        <>
          <p className="mt-2 text-xs text-slate-600">
            {due > 0 ? `${due} topic${due === 1 ? '' : 's'} need practice.` : 'All topics are strong. You can still practise again.'}
          </p>
          <ul className="mt-2 list-none space-y-2 pl-0">
            {visible.map((t) => (
              <li key={t.topic_id} className="rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">{t.name}</p>
                    <p className="text-xs text-slate-500">{t.course_code} · {topicHint(t, context)}</p>
                  </div>
                  <button onClick={() => onQuiz(t, length)} className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-lg border-0 px-3 py-1.5 text-xs font-semibold', t.level === 'strong' ? 'bg-white text-blue-700 ring-1 ring-blue-200 hover:bg-blue-50' : 'bg-blue-600 text-white hover:bg-blue-700')}>
                    {t.level === 'strong' ? <RefreshCw className="h-3.5 w-3.5" /> : <BookOpen className="h-3.5 w-3.5" />}
                    {t.level === 'strong' ? 'Practise again' : t.level === 'untested' ? 'Start quiz' : 'Practise'}
                  </button>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((t.mastery ?? 0) * 100)} aria-label={`Mastery of ${t.name}`}>
                  <div className={cn('h-full rounded-full', t.level === 'strong' ? 'bg-green-500' : t.level === 'weak' ? 'bg-amber-500' : 'bg-slate-300')} style={{ width: `${Math.round((t.mastery ?? 0) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
          {ordered.length > VISIBLE_TOPICS && (
            <button onClick={() => setShowAll((x) => !x)} className="mt-2 border-0 bg-transparent p-0 text-xs font-semibold text-blue-700 hover:underline">
              {showAll ? 'Show fewer' : `Show all ${ordered.length} topics`}
            </button>
          )}
          <p className="mt-3 text-xs text-slate-500">
            Courses you take now: {currentCourses.length ? currentCourses.join(', ') : 'none'} ·{' '}
            <Link href="/settings" style={{ color: 'var(--link)' }} className="font-medium hover:underline">change in Settings</Link>
          </p>
        </>
      )}
    </div>
  );
}

/** Empty state of the quiz section: pick the courses you take now, saved to the shared profile. */
function CurrentCoursesPicker({ userId, profile, currentCourses, onSaved }: { userId: string; profile: StudentProfile | null; currentCourses: string[]; onSaved: () => void }) {
  const [options, setOptions] = useState<CatalogOptions | null>(null);
  const [picked, setPicked] = useState<string[]>(currentCourses);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    tutorApi.studies(userId)
      .then((s) => tutorApi.catalogOptions({ programmeId: s?.programme_id }))
      .then(setOptions, (e: Error) => setError(e.message));
  }, [userId]);
  useEffect(() => { setPicked(currentCourses); }, [currentCourses.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const fresh = await api.getStudentProfile(userId); // never overwrite newer settings with old data
      await api.putStudentProfile({ ...fresh, studies: { ...fresh.studies, current_courses: picked } });
      setSaved(true);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const toggle = (code: string) => setPicked((p) => (p.includes(code) ? p.filter((c) => c !== code) : [...p, code]));

  return (
    <div className="mt-3 rounded-xl bg-blue-50/70 p-4 ring-1 ring-blue-900/10">
      <p className="text-sm font-semibold text-slate-900">Which courses do you take now?</p>
      <p className="mt-1 text-xs text-slate-600">
        Quizzes are made for the courses you are taking now. Tick them and the topics appear here.
        Not every course has quiz topics yet (so far TIES4570 and COG1010).
      </p>
      {!options && !error && <Loader2 className="mt-3 h-4 w-4 animate-spin text-blue-500" aria-label="Loading courses" />}
      {options && (
        <ul className="mt-3 max-h-44 list-none space-y-0.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5">
          {options.courses.map((c) => (
            <li key={c.code}>
              <label className={cn('flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50', picked.includes(c.code) && 'bg-blue-50')}>
                <input type="checkbox" checked={picked.includes(c.code)} onChange={() => toggle(c.code)} className="h-4 w-4 accent-blue-600" />
                <span className="min-w-0 flex-1">{c.label}</span>
                <span className="shrink-0 text-slate-500">{c.credits} cr</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-800">Could not save: {error}</p>}
      {saved && !error && <p role="status" className="mt-2 text-xs text-slate-600">Saved. If no topics appear, these courses have no quiz topics yet.</p>}
      <div className="mt-3 flex justify-end">
        <button onClick={save} disabled={busy || !profile || !picked.length} className="inline-flex items-center gap-1.5 rounded-lg border-0 bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save my courses
        </button>
      </div>
    </div>
  );
}

const OPPORTUNITY_SOURCES: Record<OpportunityLink['source'], string> = {
  demo: 'Demo data',
  sisu: 'Live from JYU Sisu',
  mobility_online: 'Live from JYU Mobility-Online',
};

/** Summer and winter schools and Erasmus exchanges open to the student; those with a deadline also go to the Planner. */
export function Opportunities({ opportunities, bare }: { opportunities: OpportunityLink[]; bare?: boolean }) {
  if (!opportunities.length) return null;
  return (
    <div className={bare ? '' : 'mt-5 border-t border-slate-100 pt-4'}>
      {!bare && <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><CalendarDays className="h-4 w-4 text-blue-600" />Schools and exchanges for you</h3>}
      <ul className="mt-2 list-none space-y-2 pl-0">
        {opportunities.map((o) => (
          <li key={o.title} className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              {o.url ? (
                <a href={o.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--link)' }} className="inline-flex items-center gap-1 text-sm font-medium hover:underline">
                  {o.title} <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <p className="text-sm font-medium text-slate-800">{o.title}</p>
              )}
              <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', o.source === 'demo' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')}>
                {OPPORTUNITY_SOURCES[o.source]}
              </span>
            </div>
            <p className="text-xs text-slate-500">{o.reason}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Forums and communities the Tutor found for the student's courses and interests (not scheduled by the Planner). */
export function Forums({ forums, bare }: { forums: ForumLink[]; bare?: boolean }) {
  if (!forums.length) return null;
  return (
    <div className={bare ? '' : 'mt-5 border-t border-slate-100 pt-4'}>
      {!bare && <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><Users className="h-4 w-4 text-blue-600" />Communities for you</h3>}
      <ul className="mt-2 list-none space-y-2 pl-0">
        {forums.map((f) => (
          <li key={f.title} className="rounded-xl bg-slate-50 px-3 py-2">
            {f.url ? (
              <a href={f.url} target="_blank" rel="noreferrer" style={{ color: 'var(--link)' }} className="inline-flex items-center gap-1 text-sm font-medium hover:underline">{f.title}<ExternalLink className="h-3 w-3" /></a>
            ) : (
              <p className="text-sm font-medium text-slate-800">{f.title}</p>
            )}
            <p className="text-xs text-slate-500">{f.reason}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Sends the Tutor's suggestions to the Planner, like the other agents do after each run; resolves to a status line. */
export function sendToPlannerAutomatically(context: TutorContext): Promise<string> {
  return tutorApi.sendToPlanner(context).then(
    (r) => plannerSyncMessage(r.stored, r.withdrawn.length),
    (e: Error) => `Could not send the suggestions to the Planner: ${e.message}`,
  );
}

function plannerSyncMessage(stored: number, withdrawn: number): string {
  const dropped = withdrawn ? `, and withdrew ${withdrawn} that are no longer needed` : '';
  return `${stored} Tutor suggestions went to the Planner automatically${dropped}. The Planner decides what to schedule.`;
}

/** All topics: weak first (weakest first), then untested, then strong ones (soonest refresh first). */
function orderTopics(topics: TopicStatus[], _context: TutorContext): TopicStatus[] {
  const weak = topics.filter((t) => t.level === 'weak').sort((a, b) => (a.mastery ?? 0) - (b.mastery ?? 0));
  const untested = topics.filter((t) => t.level === 'untested');
  const strong = topics.filter((t) => t.level === 'strong').sort((a, b) => (a.next_review ?? '').localeCompare(b.next_review ?? ''));
  return [...weak, ...untested, ...strong];
}

function topicHint(t: TopicStatus, context: TutorContext): string {
  if (t.level === 'untested') return 'not tested yet';
  if (t.level === 'weak') return `${percent(t.mastery ?? 0)} mastery`;
  const due = t.next_review! <= context.today ? 'refresh due now' : `refresh due ${fmtDay(t.next_review!)}`;
  return `${percent(t.mastery ?? 0)} mastery · ${due}`;
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function fmtDay(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}
