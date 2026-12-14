'use client';

import { useEffect, useState } from 'react';
import { CalendarCheck, Download, Loader2, SlidersHorizontal, Sparkles } from 'lucide-react';

import { api } from '@/lib/api';
import { CLASS_META, GOAL_META } from '@/lib/meta';
import { type Goal, type GoalClass, GOALS, type Plan, type ScheduledActivity } from '@/lib/types';
import { cn } from '@/lib/cognipath/theme';

type Props = {
  plan: Plan | null;
  userId: string;
  readOnly: boolean;
  busy: boolean;
  steering: boolean;
  /** changes whenever decisions change, so the accepted list reloads */
  refreshKey: string;
  onSteer: (classes: Partial<Record<Goal, GoalClass>>, limits: Partial<Record<Goal, number>>) => void;
};

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Steer the balance, export the plan to a calendar, and see the sessions you accepted. */
export default function PlanTools({ plan, userId, readOnly, busy, steering, refreshKey, onSteer }: Props) {
  const goals = plan ? GOALS.filter((g) => plan.scores.achieved[g] !== undefined) : [];
  const [classes, setClasses] = useState<Partial<Record<Goal, GoalClass>>>({});
  const [limits, setLimits] = useState<Partial<Record<Goal, number>>>({});
  const [accepted, setAccepted] = useState<ScheduledActivity[] | null>(null);
  const [acceptedError, setAcceptedError] = useState(false);

  useEffect(() => { setClasses({}); setLimits({}); }, [plan?.plan_id]);
  useEffect(() => {
    setAcceptedError(false);
    api.schedule(userId).then(setAccepted, () => { setAccepted([]); setAcceptedError(true); });
  }, [userId, refreshKey]);

  if (!plan) return null;
  const cls = (g: Goal): GoalClass => classes[g] ?? 'keep';
  const improve = goals.filter((g) => cls(g) === 'improve');
  const give = goals.filter((g) => cls(g) === 'worsen');
  const hint = !improve.length
    ? 'Choose a goal to improve.'
    : !give.length
      ? 'Another goal has to give a little. Choose "Can give" for one.'
      : `More ${improve.map((g) => GOAL_META[g].label.toLowerCase()).join(' and ')}, paid for by ${give.map((g) => GOAL_META[g].label.toLowerCase()).join(' and ')}.`;

  return (
    <section className="space-y-5 rounded-2xl bg-white p-6 ring-1 ring-slate-900/5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-slate-900">Plan tools</h2>
        <a href={api.icsUrl(plan.plan_id)} download="cognipath-plan.ics" style={{ color: '#1d4ed8' }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold no-underline hover:bg-blue-100"
          title="Import into Outlook, Google or Apple Calendar">
          <Download className="h-3.5 w-3.5" />Export to calendar (.ics)
        </a>
      </div>

      <div>
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><SlidersHorizontal className="h-4 w-4 text-blue-600" />Not quite right? Steer it</h3>
        <p className="mt-0.5 text-xs text-slate-500">Say what should get better, what must stay, and what may give way.</p>
        <ul className="mt-3 list-none space-y-3 pl-0">
          {goals.map((g) => {
            const Icon = GOAL_META[g].icon;
            const now = Math.floor((plan.scores.achieved[g] ?? 0) * 100);
            return (
              <li key={g}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800"><Icon className="h-3.5 w-3.5" />{GOAL_META[g].label} <span className="text-xs font-normal text-slate-500">now {now}%</span></span>
                  <div className="inline-flex rounded-full bg-slate-100 p-0.5" role="radiogroup" aria-label={GOAL_META[g].label}>
                    {(Object.keys(CLASS_META) as GoalClass[]).map((c) => (
                      <button key={c} type="button" role="radio" aria-checked={cls(g) === c} title={CLASS_META[c].hint}
                        onClick={() => setClasses({ ...classes, [g]: c })}
                        className={cn('rounded-full border-0 px-3 py-1 text-xs font-semibold',
                          cls(g) === c ? (c === 'improve' ? 'bg-green-600 text-white' : c === 'worsen' ? 'bg-amber-500 text-white' : 'bg-white text-slate-800 shadow-sm') : 'bg-transparent text-slate-600 hover:text-slate-900')}>
                        {CLASS_META[c].label}
                      </button>
                    ))}
                  </div>
                </div>
                {cls(g) === 'worsen' && (
                  <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-600">
                    Not below
                    <input type="range" min={0} max={now} step={1} value={limits[g] !== undefined ? Math.round(limits[g]! * 100) : 0}
                      onChange={(e) => setLimits({ ...limits, [g]: Number(e.target.value) / 100 })} className="flex-1 accent-amber-500" />
                    <b className="w-10 text-right">{limits[g] ? `${Math.round(limits[g]! * 100)}%` : 'any'}</b>
                  </label>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500">{hint}</span>
          <button type="button" disabled={readOnly || busy || !improve.length || !give.length}
            onClick={() => onSteer(Object.fromEntries(goals.map((g) => [g, cls(g)])), Object.fromEntries(give.filter((g) => limits[g]).map((g) => [g, limits[g]!])))}
            className="inline-flex items-center gap-1.5 rounded-lg border-0 bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
            {steering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}Find that plan
          </button>
        </div>
      </div>

      <div className="border-t border-slate-100 pt-4">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><CalendarCheck className="h-4 w-4 text-blue-600" />Accepted sessions</h3>
        {accepted === null ? (
          <Loader2 className="mt-2 h-4 w-4 animate-spin text-slate-400" aria-label="Loading" />
        ) : acceptedError ? (
          <p className="mt-1 text-xs text-slate-500">Could not load the accepted sessions.</p>
        ) : accepted.length === 0 ? (
          <p className="mt-1 text-xs text-slate-500">Nothing accepted yet. Accept items in "Review your plan" and they appear here.</p>
        ) : (
          <ul className="mt-2 list-none space-y-1.5 pl-0">
            {accepted.slice(0, 8).map((a) => (
              <li key={`${a.proposal_id}-${a.start}`} className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <span className="min-w-0 font-medium text-slate-800">{a.title}</span>
                <span className="shrink-0 text-slate-500">{fmt(a.start)}</span>
              </li>
            ))}
            {accepted.length > 8 && <li className="text-xs text-slate-500">and {accepted.length - 8} more</li>}
          </ul>
        )}
      </div>
    </section>
  );
}
