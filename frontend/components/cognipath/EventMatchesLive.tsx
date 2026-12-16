'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, MapPin, Ticket } from 'lucide-react';

import { useUser } from '@/components/UserProvider';
import { eventApi, isUpcoming, type EventInfo, type Recommendation } from '@/lib/event';

const card = 'rounded-2xl bg-white p-6 ring-1 ring-slate-900/5';

const whenOf = (e: EventInfo) =>
  e.start
    ? new Date(e.start).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : e.time_note || 'Time not given';
const when = (r: Recommendation) => whenOf(r.event);
const placeOf = (e: EventInfo) => (e.online ? 'Online' : [e.venue, e.city].filter(Boolean).join(', ') || 'Place not given');

const COMING = 5; // events listed under "Coming up"

/** The best events the Event Agent found for this student (social goal, green). */
export default function EventMatchesLive() {
  const { userId } = useUser();
  const [state, setState] = useState<'loading' | 'ready' | 'nosetup' | 'error'>('loading');
  const [rows, setRows] = useState<Recommendation[]>([]);
  const [error, setError] = useState('');
  // The next few events in the whole list, with how many there are in total. The server cannot sort by date,
  // so this reads one page of 200 and keeps the soonest upcoming ones.
  const [coming, setComing] = useState<{ total: number; events: { id: string; event: EventInfo }[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    eventApi.catalog(200, 0).then(
      (p) => {
        if (cancelled) return;
        const next = p.events
          .filter(({ event }) => isUpcoming(event) && !!event.start)
          .sort((a, b) => (a.event.start ?? '').localeCompare(b.event.start ?? ''))
          .slice(0, COMING);
        setComing({ total: p.total, events: next });
      },
      () => !cancelled && setComing(null),
    );
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const prefs = await eventApi.getPreferences(userId);
        if (cancelled) return;
        if (!prefs) return setState('nosetup');
        const recs = await eventApi.recommendations(userId);
        if (cancelled) return;
        setRows(recs.filter((r) => r.decision === 'recommend').slice(0, 3));
        setState('ready');
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Event Agent not reachable');
        setState('error');
      }
    })();
    return () => { cancelled = true; };
  }, [userId]);

  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-green-100 text-green-700"><Ticket className="h-4 w-4" /></span>Events for you</h3>
        <Link href="/events" className="inline-flex items-center gap-1 text-sm font-medium text-green-700 hover:underline">Open<ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>

      {state === 'loading' && <p className="mt-4 text-sm text-slate-500">Loading events…</p>}
      {state === 'error' && <p className="mt-4 text-sm text-slate-600">{error}</p>}
      {state === 'nosetup' && (
        <p className="mt-4 text-sm text-slate-600">
          Tell the Event Agent what you like and it will pick events for you.{' '}
          <Link href="/events" className="font-medium text-green-700 hover:underline">Set up events</Link>
        </p>
      )}
      {state === 'ready' && rows.length === 0 && (
        <p className="mt-4 text-sm text-slate-600">
          No recommended events yet. <Link href="/events" className="font-medium text-green-700 hover:underline">Find events</Link>
        </p>
      )}
      {state === 'ready' && rows.length > 0 && (
        <ul className="mt-4 space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="rounded-xl bg-slate-50 p-3">
              <p className="text-sm font-semibold">{r.event.title}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                <span>{when(r)}</span>
                <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{r.event.online ? 'Online' : [r.event.venue, r.event.city].filter(Boolean).join(', ') || 'Place not given'}</span>
                <span className="font-medium text-green-700">{Math.round(r.score * 100)}% match</span>
              </p>
            </li>
          ))}
        </ul>
      )}

      {coming && coming.events.length > 0 && (
        <div className="mt-5 pt-4" style={{ borderTop: '1px solid var(--border)' }}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Coming up</p>
          <ul className="mt-2 space-y-2">
            {coming.events.map(({ id, event: e }) => (
              <li key={id} className="text-sm">
                <p className="font-medium">{e.title}</p>
                <p className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                  <span>{whenOf(e)}</span>
                  <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{placeOf(e)}</span>
                </p>
              </li>
            ))}
          </ul>
          <Link href="/events" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-green-700 hover:underline">
            See all events{coming.total ? ` (${coming.total})` : ''} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}
