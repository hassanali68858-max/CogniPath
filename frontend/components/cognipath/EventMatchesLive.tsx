'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, MapPin, Ticket } from 'lucide-react';

import { useUser } from '@/components/UserProvider';
import { eventApi, type Recommendation } from '@/lib/event';

const card = 'rounded-2xl bg-white p-6 ring-1 ring-slate-900/5';

const when = (r: Recommendation) =>
  r.event.start
    ? new Date(r.event.start).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : r.event.time_note || 'Time not given';

/** The best events the Event Agent found for this student (social goal, green). */
export default function EventMatchesLive() {
  const { userId } = useUser();
  const [state, setState] = useState<'loading' | 'ready' | 'nosetup' | 'error'>('loading');
  const [rows, setRows] = useState<Recommendation[]>([]);
  const [error, setError] = useState('');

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
          No strong matches yet. <Link href="/events" className="font-medium text-green-700 hover:underline">Find events</Link>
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
    </div>
  );
}
