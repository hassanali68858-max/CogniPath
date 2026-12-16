// "Update events": lets a logged-in student start a fresh read of the event listings.
// The Event Agent only accepts that from its operator, so the operator token stays here on the server
// (env EVENT_OPERATOR_TOKEN) and never reaches the browser. To protect the event sites, a new update
// is refused while one is running and for a few hours after the last one (env EVENT_UPDATE_COOLDOWN_HOURS, default 6).

import { NextResponse } from 'next/server';

import { auth } from '@/auth';

const EVENT_URL = process.env.EVENT_URL ?? 'http://127.0.0.1:8002';
const TOKEN = process.env.EVENT_OPERATOR_TOKEN ?? '';
const COOLDOWN_HOURS = Number(process.env.EVENT_UPDATE_COOLDOWN_HOURS ?? 6);
const ACTIVE = ['queued', 'running', 'matching'];
const DONE = ['succeeded', 'partial'];

type Run = { id: string; status: string; created_at: string };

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

function summary(runs: Run[]) {
  const latest = runs[0];
  const lastDone = runs.find((r) => DONE.includes(r.status));
  const running = runs.some((r) => ACTIVE.includes(r.status));
  const nextAllowedAt =
    latest && latest.status !== 'failed' ? new Date(Date.parse(latest.created_at) + COOLDOWN_HOURS * 3_600_000).toISOString() : null;
  return {
    configured: true,
    running,
    lastStatus: latest?.status ?? null,
    lastUpdated: lastDone?.created_at ?? null,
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

export async function POST() {
  if (!(await auth())?.user?.id) return problem('Please sign in.', 401);
  if (!TOKEN) return problem('Updating events is not set up on this server yet.', 503);
  try {
    const runs = await recentRuns();
    const now = summary(runs);
    if (now.running) return NextResponse.json(now); // already on its way: just follow it
    if (now.nextAllowedAt && Date.parse(now.nextAllowedAt) > Date.now()) {
      return problem(`The events were updated recently. You can update them again after ${new Date(now.nextAllowedAt).toUTCString()}.`, 429);
    }
    const res = await agent('/ingestion/runs', { method: 'POST', body: '{}' });
    if (!res.ok) return problem(`The Event Agent refused the update (${res.status}).`, 502);
    return NextResponse.json(summary(await recentRuns()));
  } catch {
    return problem('Cannot reach the Event Agent. Is it running?', 502);
  }
}
