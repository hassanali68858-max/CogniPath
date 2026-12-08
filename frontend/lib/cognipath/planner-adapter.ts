// Turns the Planner API's `Plan` objects into the dashboard's view models.
// Pure functions only (no fetching), so they are easy to test.

import { MODE_META } from '@/lib/meta';
import { GOALS, type ActivityProposal, type Plan, type PlannerProfile } from '@/lib/types';
import { datePart } from '@/lib/format';
import type { AgentSource, ChangeTag, Commitment, DroppedView, GoalType, PlanVersion, ScheduledItem } from './types';

/** The API sends "2026-11-04T14:00:00"; the calendar works with "2026-11-04T14:00". */
const trim = (iso: string) => iso.slice(0, 16);

/** Same wording as the /plan page: the backend label ("More study"), else our own, else the raw mode. */
export const versionName = (p: Pick<Plan, 'label' | 'mode'>) => p.label || MODE_META[p.mode]?.label || p.mode;

const agents = (list: string[]) => list as AgentSource[];

export function toVersion(plan: Plan, known: Map<string, ActivityProposal>): PlanVersion {
  const added = new Set(plan.changes?.added ?? []);
  const moved = new Set(plan.changes?.moved ?? []);

  const items: ScheduledItem[] = plan.items
    .map((i) => {
      const p = known.get(i.proposal_id);
      const tag: ChangeTag =
        i.decision === 'rejected' ? 'REJECTED' : added.has(i.proposal_id) ? 'NEW' : moved.has(i.proposal_id) ? 'MOVED' : 'UNCHANGED';
      return {
        id: i.item_id,
        proposal_id: i.proposal_id,
        title: i.title,
        explanation: i.explanation,
        source_agents: agents(i.source_agents),
        value: i.value,
        sessions: i.sessions.map((s) => ({ start: trim(s.start), end: trim(s.end) })),
        decision: i.decision,
        change_tag: tag,
        fixed: !!p?.fixed_time,
        resource_url: p?.resource_url ?? undefined,
        location: p?.location ?? undefined,
      };
    })
    .filter((i) => i.sessions.length > 0)
    .sort((a, b) => a.sessions[0].start.localeCompare(b.sessions[0].start));

  const dropped: DroppedView[] = plan.dropped.map((d) => ({
    proposal_id: d.proposal_id,
    title: d.title,
    explanation: d.explanation,
    source_agents: agents(d.source_agents),
  }));

  const kept = {} as Record<GoalType, number>;
  for (const g of GOALS) kept[g] = Math.round((plan.scores.achieved[g] ?? 0) * 100);

  return {
    id: plan.plan_id,
    mode: plan.mode,
    label: versionName(plan),
    status: plan.status,
    kept_percentages: kept,
    items,
    dropped_items: dropped,
    horizon_start: datePart(plan.horizon_start),
    horizon_end: datePart(plan.horizon_end),
    summary: plan.changes?.summary || undefined,
    notes: plan.changes?.notes ?? [],
  };
}

/** Lectures, work shifts and other fixed things the student entered on the profile page. */
export function toCommitments(profile: PlannerProfile | null): Commitment[] {
  return (profile?.busy_blocks ?? []).map((b, i) => ({
    id: `busy-${i}`,
    title: b.title,
    start: trim(b.start),
    end: trim(b.end),
  }));
}

/** Plans of the same run that the student can still compare (the same rule as the /plan page). */
export function liveVersions(run: Plan[], currentId: string): Plan[] {
  const live = run.filter((p) => p.status !== 'superseded' && (p.status !== 'discarded' || p.plan_id === currentId));
  return live.length ? live : run;
}
