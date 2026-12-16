// "Get events": lets a logged-in student start a fresh read of the event listings.
// The Event Agent only accepts that from its operator, so the operator token stays here on the server
// (env EVENT_OPERATOR_TOKEN) and never reaches the browser. To protect the event sites, a new import is refused
// while one is running, and for a few hours after the last one (env EVENT_UPDATE_COOLDOWN_HOURS, default 6;
// 0 turns the wait off). A small test import (a "how many events" number is given) skips the wait.

import { NextResponse } from 'next/server';

import { auth } from '@/auth';

const EVENT_URL = process.env.EVENT_URL ?? 'http://127.0.0.1:8002';
const TOKEN = process.env.EVENT_OPERATOR_TOKEN ?? '';
const COOLDOWN_HOURS = (() => {
  const n = Number(process.env.EVENT_UPDATE_COOLDOWN_HOURS);
  return process.env.EVENT_UPDATE_COOLDOWN_HOURS?.trim() && Number.isFinite(n) && n >= 0 ? n : 6;
})();
const SOURCE = 'keski-suomi';
const MAX_LIMIT = 1000;
const ACTIVE = ['queued', 'running', 'matching'];
const DONE = ['succeeded', 'partial'];

type Counts = { inserted?: number; updated?: number; unchanged?: number; failed?: number; error?: string };
type Run = { id: string; status: string; created_at: string; results?: Record<string, Counts> | null };

async function agent(path: string, init?: RequestInit) {
  return fetch(`${EVENT_URL}${path}`, {
    ...init,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
  });
}

async function recentRuns(): Promise<Run[]> {
  const res = await agent('/ingestion/runs');
  if (!res.ok) throw new Error(`The Event Agent answered ${res.status}.`);
  return (await res.json()) as Run[]; // newest first
}

/** Adds up the counts of all sources in a run, and picks the first error message if there is one. */
function counts(run: Run | undefined) {
  const parts = Object.values(run?.results ?? {});
  const sum = (key: 'inserted' | 'updated' | 'unchanged' | 'failed') => parts.reduce((n, p) => n + (p[key] ?? 0), 0);
  return {
    inserted: sum('inserted'),
    updated: sum('updated'),
    unchanged: sum('unchanged'),
    failed: sum('failed'),
    error: parts.find((p) => p.error)?.error ?? null,
  };
}

function summary(runs: Run[]) {
  const latest = runs[0];
  const lastDone = runs.find((r) => DONE.includes(r.status));
  const running = runs.some((r) => ACTIVE.includes(r.status));
  const nextAllowedAt =
    latest && latest.status !== 'failed' ? new Date(Date.parse(latest.created_at) + COOLDOWN_HOURS * 3_600_000).toISOString() : null;
  return {
    configured: true,
    running,
    runId: runs.find((r) => ACTIVE.includes(r.status))?.id ?? latest?.id ?? null,
    lastStatus: latest?.status ?? null,
    lastUpdated: lastDone?.created_at ?? null,
    lastCounts: counts(latest), // what the newest run did: inserted, updated, unchanged, failed, error
    nextAllowedAt: running ? null : nextAllowedAt,
  };
}

const problem = (detail: string, status: number) => NextResponse.json({ detail }, { status });

export async function GET() {
  if (!(await auth())?.user?.id) return problem('Please sign in.', 401);
  if (!TOKEN) return NextResponse.json({ configured: false });
  try {
    return NextResponse.json(summary(await recentRuns()));
  } catch {
    return problem('Cannot reach the Event Agent. Is it running?', 502);
  }
}

/** POST body: { "limit": 10 } for a small import, or {} / { "limit": null } for all events. */
export async function POST(req: Request) {
  if (!(await auth())?.user?.id) return problem('Please sign in.', 401);
  if (!TOKEN) return problem('Getting events is not set up on this server yet.', 503);

  let limit: number | null = null;
  try {
    const body = (await req.json().catch(() => ({}))) as { limit?: unknown } | null;
    const raw = body?.limit;
    if (raw !== undefined && raw !== null && raw !== '') {
      if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > MAX_LIMIT) {
        return problem(`Enter a whole number from 1 to ${MAX_LIMIT}.`, 400);
      }
      limit = raw;
    }
  } catch {
    return problem('The request is not valid.', 400);
  }

  try {
    const runs = await recentRuns();
    const now = summary(runs);
    if (now.running) return NextResponse.json(now); // already on its way: just follow it
    // A small test import (with a number) is not held back by the wait.
    if (limit === null && now.nextAllowedAt && Date.parse(now.nextAllowedAt) > Date.now()) {
      return problem(`The events were updated recently. You can update them again after ${new Date(now.nextAllowedAt).toUTCString()}.`, 429);
    }
    const res = await agent('/ingestion/runs', {
      method: 'POST',
      body: JSON.stringify(limit === null ? { source_keys: [SOURCE] } : { source_keys: [SOURCE], limit }),
    });
    if (!res.ok) return problem(`The Event Agent refused the import (${res.status}).`, 502);
    return NextResponse.json(summary(await recentRuns()));
  } catch {
    return problem('Cannot reach the Event Agent. Is it running?', 502);
  }
}
