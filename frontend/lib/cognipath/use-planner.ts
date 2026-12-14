'use client';

// Everything the dashboard needs from the Planner API, in one hook.
// It follows the same flow as the /plan page: current plan -> its run -> accept / reject -> re-plan.

import { useCallback, useEffect, useMemo, useState } from 'react';

import { useStatus } from '@/components/StatusProvider';
import { useToast } from '@/components/Toast';
import { DEFAULT_USER, useUser } from '@/components/UserProvider';
import { ApiError, api } from '@/lib/api';
import type { ActivityProposal, Decision, Goal, GoalClass, Plan } from '@/lib/types';
import { liveVersions, toCommitments, toVersion } from './planner-adapter';

export type Busy = null | 'run' | 'decide' | 'replan' | 'steer';

function thisMonday(): string {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export function usePlanner() {
  const { userId } = useUser();
  const { status, refresh } = useStatus();
  const toast = useToast();

  const [plans, setPlans] = useState<Plan[] | null>(null); // null = still loading
  const [planId, setPlanId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  // Proposals we have seen, kept even after one is rejected (the backend then stops listing it).
  const [known, setKnown] = useState<Map<string, ActivityProposal>>(new Map());

  useEffect(() => {
    setKnown((prev) => {
      const next = new Map(prev);
      status.proposals.forEach((p) => next.set(p.proposal_id, p));
      return next;
    });
  }, [status.proposals]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const current = await api.currentPlan(userId);
      const run = current.run_id ? await api.getRun(current.run_id).catch(() => [current]) : [current];
      setPlans(liveVersions(run, current.plan_id));
      setPlanId(current.plan_id);
    } catch (e) {
      setPlans([]);
      setPlanId(null);
      // 404 just means "no plan yet"; anything else (backend down, 500) is an error to show
      if (!(e instanceof ApiError && e.status === 404)) setError(errorText(e));
    }
  }, [userId]);

  useEffect(() => {
    setPlans(null);
    load();
  }, [load]);

  const versions = useMemo(() => (plans ?? []).map((p) => toVersion(p, known)), [plans, known]);
  const active = versions.find((v) => v.id === planId) ?? versions[0] ?? null;
  const commitments = useMemo(() => toCommitments(status.profile), [status.profile]);
  const readOnly = !active || active.status === 'discarded' || active.status === 'superseded';

  async function act(kind: Exclude<Busy, null>, fn: () => Promise<void>) {
    setBusy(kind);
    try {
      await fn();
      await refresh(); // keeps the sidebar steps and the other pages in step
    } catch (e) {
      toast('error', 'Something went wrong', errorText(e));
    } finally {
      setBusy(null);
    }
  }

  /** Accept / reject / undo one item. The backend saves it straight away. */
  const decide = (itemId: string, decision: Decision) =>
    act('decide', async () => {
      if (!active) return;
      const updated = await api.decide(active.id, [{ item_id: itemId, decision }]);
      // the first decision discards the other versions of the same run
      setPlans((ps) =>
        (ps ?? []).map((p) =>
          p.plan_id === updated.plan_id
            ? updated
            : p.run_id === updated.run_id && (p.status === 'draft' || p.status === 'partial')
              ? { ...p, status: 'discarded' }
              : p,
        ),
      );
      if (decision === 'rejected') {
        const title = active.items.find((i) => i.id === itemId)?.title ?? 'this item';
        toast('info', `Rejected “${title}”`, 'It will not be planned again. Undo it any time.');
      }
    });

  /** Keep accepted items, drop rejected ones, plan the rest again. */
  const replan = () =>
    act('replan', async () => {
      if (!active) return;
      const result = await api.replan(active.id);
      setPlans(result);
      setPlanId(result[0].plan_id);
      toast('success', 'Re-planned', result[0].changes?.summary ?? '');
    });

  /** NIMBUS steering: improve some goals, keep some, let others give a little. Returns a message if it cannot be done. */
  const steer = (classes: Partial<Record<Goal, GoalClass>>, limits: Partial<Record<Goal, number>>) =>
    act('steer', async () => {
      if (!active) return;
      let result: Plan;
      try {
        result = await api.steer(active.id, { classes, limits });
      } catch (e) {
        // 422 = the wish itself cannot be met; that is an answer, not an error
        if (e instanceof ApiError && e.status === 422) return toast('info', 'Not possible with those rules', e.message);
        throw e;
      }
      setPlans((ps) => [...(ps ?? []).filter((p) => p.plan_id !== result.plan_id), result]);
      setPlanId(result.plan_id);
      if (result.message) toast('info', 'No better plan under those rules', result.message);
      else toast('success', 'New version ready', result.tradeoff?.summary ?? 'Compare it with the other versions.');
    });

  /** First plan for this student (needs a profile and proposals; the Start page can load the demo ones). */
  const makePlan = () =>
    act('run', async () => {
      if (!status.profile) throw new Error('Set up “About you” first, or load the demo student on the Start page.');
      // the demo student has a fixed fortnight; everybody else plans from this week
      const info = userId === DEFAULT_USER ? await api.demoInfo().catch(() => null) : null;
      const result = await api.run(userId, info?.horizon_start ?? thisMonday(), info?.days ?? 14);
      setPlans(result);
      setPlanId(result[0].plan_id);
      toast('success', `${result.length} versions ready`, 'Compare them, then accept items in the one you like.');
    });

  return {
    userId,
    loading: plans === null,
    error,
    hasProfile: !!status.profile,
    versions,
    active,
    commitments,
    readOnly,
    busy,
    select: setPlanId,
    activePlan: (plans ?? []).find((pl) => pl.plan_id === active?.id) ?? null,
    steer,
    decide,
    replan,
    makePlan,
    reload: load,
  };
}
