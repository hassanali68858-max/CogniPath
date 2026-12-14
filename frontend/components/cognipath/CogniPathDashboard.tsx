'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Briefcase,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Heart,
  Languages,
  Loader2,
  MapPin,
  Route,
} from 'lucide-react';

import { nowISO } from '@/lib/cognipath/theme';
import { usePlanner } from '@/lib/cognipath/use-planner';
import { addDays, dayLabel, rangeLabel } from '@/lib/format';
import AccountMenu from './AccountMenu';
import WeeklyCalendarGrid from './WeeklyCalendarGrid';
import PlanVersionSwitcher from './PlanVersionSwitcher';
import DecisionReviewPanel from './DecisionReviewPanel';
import TutorProgressCard from './TutorProgressCard';
import CareerMatchesLive from './CareerMatchesLive';
import EventMatchesLive from './EventMatchesLive';
import AgentHub from './AgentHub';
import { api } from '@/lib/api';
import type { StudentProfile } from '@/lib/types';
import { useUser } from '@/components/UserProvider';

const card = 'rounded-2xl bg-white p-6 ring-1 ring-slate-900/5';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function ProfileOverview({
  profile,
  loading,
  error,
}: {
  profile: StudentProfile | null;
  loading: boolean;
  error: string;
}) {
  if (loading) {
    return (
      <section className={card}>
        <p className="text-sm text-slate-500">Loading your student profile...</p>
      </section>
    );
  }

  if (error || !profile) {
    return (
      <section className={card}>
        <h2 className="font-semibold">Your student profile</h2>
        <p className="mt-2 text-sm text-red-600">
          {error || 'Your profile could not be loaded.'}
        </p>
      </section>
    );
  }

  const availability = profile.availability;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-semibold">
          Welcome, {profile.display_name || 'Student'}!
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Your shared student profile connects your study, career and social goals.
        </p>
      </div>

      {!profile.onboarded && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          Your profile setup is not complete yet.
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className={card}>
          <div className="flex items-center gap-2 text-slate-500">
            <GraduationCap size={19} />
            <h3 className="font-semibold text-slate-900">My Studies</h3>
          </div>
          <p className="mt-3 font-medium">
            {profile.studies.programme || 'Programme not set'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {profile.studies.university || 'University not set'}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Degree: {profile.studies.degree_level || 'Not specified'}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Graduation: {profile.studies.expected_graduation || 'Not set'}
          </p>
          <div className="mt-3 border-t pt-3">
            <p className="text-xs font-semibold text-slate-500">CURRENT COURSES</p>
            <p className="mt-1 text-sm">
              {profile.studies.current_courses.join(', ') || 'No courses added'}
            </p>
          </div>
        </div>

        <div className={card}>
          <div className="flex items-center gap-2 text-slate-500">
            <Briefcase size={19} />
            <h3 className="font-semibold text-slate-900">Career Goals</h3>
          </div>
          <p className="mt-3 text-xs font-semibold text-slate-500">TARGET ROLES</p>
          <p className="mt-1 text-sm">
            {profile.career.target_roles.join(', ') || 'Not specified'}
          </p>
          <p className="mt-3 text-xs font-semibold text-slate-500">SKILLS</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {profile.career.skills.length ? (
              profile.career.skills.map((skill) => (
                <span key={skill} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs">
                  {skill}
                </span>
              ))
            ) : (
              <span className="text-sm text-slate-500">No skills added</span>
            )}
          </div>
          <p className="mt-3 text-sm text-slate-600">
            Countries: {profile.career.countries.join(', ') || 'Not specified'}
          </p>
        </div>

        <div className={card}>
          <div className="flex items-center gap-2 text-slate-500">
            <Heart size={19} />
            <h3 className="font-semibold text-slate-900">My Interests</h3>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {profile.interests.length ? (
              profile.interests.map((interest) => (
                <span key={interest} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs">
                  {interest}
                </span>
              ))
            ) : (
              <span className="text-sm text-slate-500">No interests added</span>
            )}
          </div>
          <div className="mt-4 flex items-center gap-2 text-slate-500">
            <Languages size={17} />
            <span className="text-xs font-semibold">LANGUAGES</span>
          </div>
          <p className="mt-1 text-sm">
            {profile.languages.join(', ') || 'Not specified'}
          </p>
          <div className="mt-3 flex items-center gap-2 text-sm text-slate-600">
            <MapPin size={16} />
            {profile.city || 'City not set'}, {profile.country}
          </div>
        </div>

        <div className={card}>
          <div className="flex items-center gap-2 text-slate-500">
            <CalendarClock size={19} />
            <h3 className="font-semibold text-slate-900">My Availability</h3>
          </div>
          <div className="mt-3 space-y-2 text-sm">
            <p>
              <span className="text-slate-500">Day:</span>{' '}
              {availability.day_start.slice(0, 5)}–{availability.day_end.slice(0, 5)}
            </p>
            <p>
              <span className="text-slate-500">Evening from:</span>{' '}
              {availability.evening_after.slice(0, 5)}
            </p>
            <p>
              <span className="text-slate-500">Daily activity limit:</span>{' '}
              {availability.daily_cap_min} minutes
            </p>
            <div>
              <p className="text-slate-500">Free weekdays:</p>
              <p className="mt-1">
                {availability.free_weekdays.length
                  ? availability.free_weekdays
                      .map((day) => WEEKDAYS[day] ?? `Day ${day}`)
                      .join(', ')
                  : 'Not specified'}
              </p>
            </div>
          </div>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Event budget: {profile.max_event_price_eur == null
          ? 'Not set'
          : `€${profile.max_event_price_eur}`} 
        {' · '}
        Maximum travel: {profile.max_travel_km == null
          ? 'Not set'
          : `${profile.max_travel_km} km`}
      </p>
    </section>
  );
}
export default function CogniPathDashboard() {
  const p = usePlanner();
  const { userId } = useUser();

const [studentProfile, setStudentProfile] =
  useState<StudentProfile | null>(null);

const [profileLoading, setProfileLoading] = useState(true);
const [profileError, setProfileError] = useState('');

useEffect(() => {
  let cancelled = false;

  async function loadStudentProfile() {
    if (!userId) {
      setProfileError('No signed-in student was found.');
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);
    setProfileError('');

    try {
      const result = await api.getStudentProfile(userId);

      if (!cancelled) {
        setStudentProfile(result);
      }
    } catch (error) {
      if (!cancelled) {
        setProfileError(
          error instanceof Error ? error.message : 'Could not load your profile.',
        );
      }
    } finally {
      if (!cancelled) {
        setProfileLoading(false);
      }
    }
  }

  loadStudentProfile();

  return () => {
    cancelled = true;
  };
}, [userId]);
  const { active } = p;
  const [week, setWeek] = useState(0);
  const [clock, setClock] = useState(''); // set after mount so server and browser HTML match

  useEffect(() => setClock(nowISO()), []);
  useEffect(() => setWeek(0), [active?.horizon_start]);

  const weeks = active ? Math.max(1, Math.ceil((Date.parse(active.horizon_end) - Date.parse(active.horizon_start)) / 86_400_000 / 7)) : 1;
  const weekStart = active ? addDays(active.horizon_start, week * 7) : '';

  // The real clock only means something while it is inside the plan; the demo plan is a fixed fortnight.
  const inPlan = !!active && !!clock && clock.slice(0, 10) >= active.horizon_start && clock.slice(0, 10) < active.horizon_end;
  const reference = inPlan ? clock : active ? `${active.horizon_start}T00:00` : '';

  const upNext = useMemo(() => {
    if (!active) return null;
    return active.items
      .filter((i) => i.decision !== 'rejected')
      .flatMap((i) => i.sessions.map((s) => ({ item: i, session: s })))
      .filter((x) => x.session.start >= reference)
      .sort((a, b) => a.session.start.localeCompare(b.session.start))[0] ?? null;
  }, [active, reference]);

  return (
    <div className="cognipath-dashboard min-h-screen bg-[#F6F7F9] text-slate-900">
      <header className="sticky top-0 z-40 bg-white/85 ring-1 ring-slate-900/5 backdrop-blur">
        <div className="mx-auto flex max-w-375 flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white"><Route className="h-4 w-4" /></span>
            <span className="font-display text-lg font-semibold tracking-tight">CogniPath</span>
          </div>
          {p.versions.length > 0 && active && <PlanVersionSwitcher versions={p.versions} activeId={active.id} onChange={p.select} />}
          <AccountMenu />
        </div>
      </header>

      <main className="mx-auto max-w-375 space-y-8 px-4 py-6 sm:px-6">
        <AgentHub />
        <ProfileOverview
  profile={studentProfile}
  loading={profileLoading}
  error={profileError}
/>
        {p.loading ? (
          <div className="space-y-5" aria-busy="true">
            <div className="h-16 w-80 animate-pulse rounded-2xl bg-slate-200/70" />
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
              <div className="h-140 animate-pulse rounded-2xl bg-slate-200/70" />
              <div className="h-140 animate-pulse rounded-2xl bg-slate-200/70" />
            </div>
          </div>
        ) : p.error ? (
          <div role="alert" className={`${card} flex flex-col items-start gap-3`}>
            <span className="flex items-center gap-2 font-semibold"><AlertCircle className="h-4 w-4 text-red-600" />Could not load your plan</span>
            <p className="text-sm text-slate-600">{p.error}</p>
            <button onClick={p.reload} className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">Try again</button>
          </div>
        ) : !active ? (
          <div className={`${card} max-w-xl`}>
            <h1 className="font-display text-2xl font-semibold tracking-tight">No plan yet</h1>
            <p className="mt-2 text-sm text-slate-600">
              {p.hasProfile
                ? 'The agents have shared their suggestions. Make a plan and the Planner will balance study, career and social time for you.'
                : 'The Planner needs your profile and the agents’ suggestions first. The Start page can load the demo student for you.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {p.hasProfile ? (
                <button onClick={p.makePlan} disabled={p.busy === 'run'} className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60">
                  {p.busy === 'run' && <Loader2 className="h-4 w-4 animate-spin" />}Make my plan
                </button>
              ) : (
                <Link href="/start" className="rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">Go to the Start page</Link>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-3xl font-semibold tracking-tight">{dayLabel(weekStart)} to {dayLabel(addDays(weekStart, 6))}</h1>
                <p className="mt-1 text-sm text-slate-600">
                  {upNext
                    ? <>Next up: <span className="font-medium text-slate-900">{upNext.item.title}</span>, {rangeLabel(upNext.session.start, upNext.session.end)}</>
                    : 'Nothing else planned in this version.'}
                </p>
              </div>
              {weeks > 1 && (
                <div className="inline-flex items-center gap-1 rounded-full bg-white p-1 ring-1 ring-slate-900/5" role="group" aria-label="Choose week">
                  <button onClick={() => setWeek((w) => Math.max(0, w - 1))} disabled={week === 0} aria-label="Previous week" className="rounded-full p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
                  <span className="px-2 text-sm font-medium tabular-nums">Week {week + 1} of {weeks}</span>
                  <button onClick={() => setWeek((w) => Math.min(weeks - 1, w + 1))} disabled={week >= weeks - 1} aria-label="Next week" className="rounded-full p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
                </div>
              )}
            </div>

            {active.summary && (
              <div className="rounded-2xl bg-white p-4 text-sm ring-1 ring-slate-900/5">
                <p className="font-medium text-slate-900">Latest re-plan: {active.summary}</p>
                {active.notes.length > 0 && <ul className="mt-1.5 list-disc pl-5 text-slate-600">{active.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
              </div>
            )}

            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
              <WeeklyCalendarGrid
                key={active.id}
                className="animate-fade-in"
                items={active.items}
                commitments={p.commitments}
                weekStart={weekStart}
                today={inPlan ? clock.slice(0, 10) : ''}
                now={inPlan ? clock : ''}
              />
              <DecisionReviewPanel
                className="xl:sticky xl:top-20"
                items={active.items}
                dropped={active.dropped_items}
                commitments={p.commitments}
                readOnly={p.readOnly}
                busy={p.busy !== null}
                onDecide={p.decide}
                onReplan={p.replan}
                isReplanning={p.busy === 'replan'}
              />
            </div>
          </>
        )}

        <section aria-labelledby="goals-heading">
          <h2 id="goals-heading" className="mb-3 font-display text-xl font-semibold tracking-tight">Keep your goals on track</h2>
          <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
            <TutorProgressCard />
            <CareerMatchesLive />
            <EventMatchesLive />
          </div>
        </section>
      </main>
    </div>
  );
}
