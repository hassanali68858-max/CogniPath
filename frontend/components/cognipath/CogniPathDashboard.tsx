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
} from 'lucide-react';

import { nowISO } from '@/lib/cognipath/theme';
import { usePlanner } from '@/lib/cognipath/use-planner';
import { addDays, dayLabel, rangeLabel } from '@/lib/format';
import WeeklyCalendarGrid from './WeeklyCalendarGrid';
import PlanVersionSwitcher from './PlanVersionSwitcher';
import DecisionReviewPanel from './DecisionReviewPanel';
import PlanTools from './PlanTools';
import TutorProgressCard from './TutorProgressCard';
import CareerMatchesLive from './CareerMatchesLive';
import EventMatchesLive from './EventMatchesLive';
import AgentHub from './AgentHub';
import { api } from '@/lib/api';
import type { StudentProfile } from '@/lib/types';
import { useUser } from '@/components/UserProvider';

const card = 'rounded-2xl bg-white p-6 ring-1 ring-slate-900/5';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const TONES = {
  blue: { bar: 'bg-blue-500', badge: 'bg-blue-50 text-blue-600', pill: 'bg-blue-50 text-blue-800' },
  green: { bar: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-600', pill: 'bg-emerald-50 text-emerald-800' },
  orange: { bar: 'bg-orange-500', badge: 'bg-orange-50 text-orange-600', pill: 'bg-orange-50 text-orange-800' },
  violet: { bar: 'bg-violet-500', badge: 'bg-violet-50 text-violet-600', pill: 'bg-violet-50 text-violet-800' },
  slate: { bar: '', badge: '', pill: 'bg-slate-100 text-slate-700' },
} as const;
type Tone = keyof typeof TONES;

/** A profile card with a coloured top edge, an icon badge and an "Edit" link. */
function InfoCard({ title, icon, tone, children }: { title: string; icon: React.ReactNode; tone: Exclude<Tone, 'slate'>; children: React.ReactNode }) {
  const t = TONES[tone];
  return (
    <div className="relative overflow-hidden rounded-2xl bg-white p-7 pt-8 ring-1 ring-slate-900/5">
      <span className={`absolute inset-x-0 top-0 h-1.5 ${t.bar}`} />
      <div className="mb-7 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${t.badge}`}>{icon}</span>
          <h3 className="font-display text-base font-semibold text-slate-900">{title}</h3>
        </div>
        <Link href="/settings" style={{ color: 'var(--ink-3)' }} className="text-xs font-medium no-underline hover:underline">Edit</Link>
      </div>
      <div className="flex flex-col gap-6">{children}</div>
    </div>
  );
}

/** A labelled group. Uses flex gap (not margins), because the old global stylesheet resets margins. */
function Section({ label, icon, children }: { label: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{icon}{label}</p>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-4 last:border-0 last:pb-0">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="m-0 text-sm font-semibold text-slate-900">{value}</dd>
    </div>
  );
}

function Pills({ items, tone, empty, mono }: { items: string[]; tone: Tone; empty: string; mono?: boolean }) {
  if (!items.length) return <p className="text-sm text-slate-400">{empty}</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((i) => (
        <span key={i} className={`rounded-full px-3 py-1.5 text-xs font-medium ${TONES[tone].pill} ${mono ? 'font-mono' : ''}`}>{i}</span>
      ))}
    </div>
  );
}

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
        <InfoCard title="My Studies" icon={<GraduationCap size={20} />} tone="blue">
          <div className="flex flex-col gap-1.5">
            <p className="font-display text-lg font-semibold leading-snug text-slate-900">{profile.studies.programme || 'Programme not set'}</p>
            <p className="text-sm text-slate-500">{profile.studies.university || 'University not set'}</p>
          </div>
          <dl className="flex flex-col gap-4">
            <Row label="Degree" value={profile.studies.degree_level ? profile.studies.degree_level[0].toUpperCase() + profile.studies.degree_level.slice(1) : 'Not specified'} />
            <Row label="Graduation" value={profile.studies.expected_graduation || 'Not set'} />
          </dl>
          <Section label="Current courses">
            <Pills items={profile.studies.current_courses} tone="blue" empty="No courses added" mono />
          </Section>
        </InfoCard>

        <InfoCard title="Career Goals" icon={<Briefcase size={20} />} tone="green">
          <Section label="Target roles"><Pills items={profile.career.target_roles} tone="green" empty="Not specified" /></Section>
          <Section label="Skills"><Pills items={profile.career.skills} tone="green" empty="No skills added" /></Section>
          <Section label="Countries"><Pills items={profile.career.countries} tone="slate" empty="Not specified" /></Section>
        </InfoCard>

        <InfoCard title="My Interests" icon={<Heart size={20} />} tone="orange">
          <Pills items={profile.interests} tone="orange" empty="No interests added" />
          <Section label="Languages" icon={<Languages size={13} />}>
            <Pills items={profile.languages.map((l) => l.toUpperCase())} tone="slate" empty="Not specified" />
          </Section>
          <Section label="Location" icon={<MapPin size={13} />}>
            <p className="text-sm font-medium text-slate-800">{[profile.city, profile.country].filter(Boolean).join(', ') || 'Not set'}</p>
          </Section>
        </InfoCard>

        <InfoCard title="My Availability" icon={<CalendarClock size={20} />} tone="violet">
          <dl className="flex flex-col gap-4">
            <Row label="Day" value={`${availability.day_start.slice(0, 5)} – ${availability.day_end.slice(0, 5)}`} />
            <Row label="Evening from" value={availability.evening_after.slice(0, 5)} />
            <Row label="Daily limit" value={`${availability.daily_cap_min} min`} />
          </dl>
          <Section label="Free weekdays">
          <div className="flex gap-1.5" aria-label="Free weekdays">
            {WEEKDAYS.map((d, i) => {
              const free = availability.free_weekdays.includes(i);
              return (
                <span key={d} title={d + (free ? ' (free)' : '')}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold ${free ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-400'}`}>
                  {d[0]}
                </span>
              );
            })}
          </div>
          <p className="text-xs text-slate-500">
            {availability.free_weekdays.length ? availability.free_weekdays.map((d) => WEEKDAYS[d] ?? `Day ${d}`).join(', ') : 'No free days set'}
          </p>
          </Section>
        </InfoCard>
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
    <div>

      <main className="mx-auto max-w-375 space-y-8 px-4 py-6 sm:px-6">
        {p.versions.length > 0 && active && (
          <div className="flex justify-end"><PlanVersionSwitcher versions={p.versions} activeId={active.id} onChange={p.select} /></div>
        )}
        <AgentHub />
        <ProfileOverview
  profile={studentProfile}
  loading={profileLoading}
  error={profileError}
/>
        {p.loading ? (
          <div className="space-y-5" aria-busy="true">
            <div className="h-16 w-80 animate-pulse rounded-2xl bg-slate-200/70" />
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px]">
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

            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px]">
              <WeeklyCalendarGrid
                key={active.id}
                className="animate-fade-in"
                items={active.items}
                commitments={p.commitments}
                weekStart={weekStart}
                today={inPlan ? clock.slice(0, 10) : ''}
                now={inPlan ? clock : ''}
              />
              <div className="w-full min-w-0 space-y-5">
                <DecisionReviewPanel
                  items={active.items}
                  dropped={active.dropped_items}
                  commitments={p.commitments}
                  readOnly={p.readOnly}
                  busy={p.busy !== null}
                  onDecide={p.decide}
                  onReplan={p.replan}
                  isReplanning={p.busy === 'replan'}
                />
                <PlanTools
                  plan={p.activePlan}
                  userId={p.userId}
                  readOnly={p.readOnly}
                  busy={p.busy !== null}
                  steering={p.busy === 'steer'}
                  refreshKey={(active.items.map((i) => i.decision ?? '').join(',')) + active.id}
                  onSteer={p.steer}
                />
              </div>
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
