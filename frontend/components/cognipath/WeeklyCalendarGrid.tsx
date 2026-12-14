'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ExternalLink, Lock, MapPin, Sparkles, X } from 'lucide-react';
import type { Commitment, ScheduledItem } from '@/lib/cognipath/types';
import { CHANGE_TAG_STYLES, GOAL_STYLES, SOURCE_LABELS, cn, dominantGoal } from '@/lib/cognipath/theme';
import { datePart, minutesOfDay, rangeLabel } from '@/lib/format';

const START_MIN = 8 * 60;
const END_MIN = 22 * 60;
const SLOT_MIN = 30;
const SLOT_PX = 32;
const SLOTS = (END_MIN - START_MIN) / SLOT_MIN;
const GRID_H = SLOTS * SLOT_PX;

interface Props {
  items: ScheduledItem[];
  commitments: Commitment[]; // lectures, work shifts from the profile
  weekStart: string; // first day shown, "YYYY-MM-DD"
  today?: string; // "YYYY-MM-DD" to highlight, or '' when today is outside the plan
  now?: string; // "YYYY-MM-DDTHH:mm" for the red time line, or ''
  className?: string;
}

/** One rectangle on the calendar: a session of a planned item, or a commitment. */
interface Card {
  key: string;
  title: string;
  start: string;
  end: string;
  item?: ScheduledItem;
  commitment?: Commitment;
}

function weekDays(start: string) {
  const [y, m, d] = start.split('-').map(Number);
  return Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    return {
      iso: dt.toISOString().slice(0, 10),
      label: dt.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }),
      day: dt.getUTCDate(),
    };
  });
}

interface Placed { card: Card; top: number; height: number; lane: number; lanes: number }

/** Greedy lane assignment so overlapping cards sit side by side. */
function layoutDay(cards: Card[]): Placed[] {
  const sorted = [...cards].sort((a, b) => a.start.localeCompare(b.start));
  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    cluster.forEach((p) => (p.lanes = laneEnds.length));
    out.push(...cluster);
    cluster = [];
    laneEnds = [];
  };
  for (const card of sorted) {
    const s = Math.max(minutesOfDay(card.start), START_MIN);
    const e = Math.min(minutesOfDay(card.end), END_MIN);
    if (e <= s) continue;
    if (s >= clusterEnd && cluster.length) flush();
    let lane = laneEnds.findIndex((end) => end <= s);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(e); } else laneEnds[lane] = e;
    clusterEnd = Math.max(clusterEnd, e);
    cluster.push({
      card, lane, lanes: 1,
      top: ((s - START_MIN) / SLOT_MIN) * SLOT_PX,
      height: Math.max(((e - s) / SLOT_MIN) * SLOT_PX - 3, 22),
    });
  }
  flush();
  return out;
}

export default function WeeklyCalendarGrid({ items, commitments, weekStart, today, now, className }: Props) {
  const days = useMemo(() => weekDays(weekStart), [weekStart]);

  const byDay = useMemo(() => {
    const cards: Card[] = [
      ...items.flatMap((it) => it.sessions.map((s, i) => ({ key: `${it.id}#${i}`, title: it.title, start: s.start, end: s.end, item: it }))),
      ...commitments.map((c) => ({ key: c.id, title: c.title, start: c.start, end: c.end, commitment: c })),
    ];
    return days.map((d) => layoutDay(cards.filter((c) => datePart(c.start) === d.iso)));
  }, [days, items, commitments]);

  const nowDate = now ? datePart(now) : '';
  const nowMin = now ? minutesOfDay(now) : -1;

  const outerRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ card: Card; left: number; top: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (popRef.current?.contains(t) || t.closest('[data-item-card]')) return;
      setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // close the popover when the week or the plan changes
  useEffect(() => setOpen(null), [weekStart, items]);

  function openCard(card: Card, el: HTMLElement) {
    const outer = outerRef.current!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const W = 340;
    let left = r.right - outer.left + 8;
    if (left + W > outer.width) left = Math.max(8, r.left - outer.left - W - 8);
    const top = Math.min(Math.max(r.top - outer.top, 72), Math.max(72, outer.height - 360));
    setOpen({ card, left, top });
  }

  const hours = Array.from({ length: SLOTS }, (_, i) => START_MIN + i * SLOT_MIN);

  return (
    <section aria-label="Weekly calendar" className={cn('overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/5', className)}>
      <AgendaView days={days} byDay={byDay} today={today ?? ''} />
      <div ref={outerRef} className="relative hidden md:block">
        <div className="max-h-170 overflow-auto">
          <div className="[display:grid] min-w-[880px]" style={{ gridTemplateColumns: '56px repeat(7, minmax(112px, 1fr))' }}>
            <div className="sticky top-0 z-20 bg-white/95 backdrop-blur" />
            {days.map((d) => {
              const isToday = d.iso === today;
              return (
                <div key={d.iso} className="sticky top-0 z-20 flex flex-col items-center gap-0.5 bg-white/95 py-2.5 backdrop-blur">
                  <span className={cn('text-xs font-medium', isToday ? 'text-slate-900' : 'text-slate-500')}>{d.label}</span>
                  <span className={cn('flex h-8 w-8 items-center justify-center rounded-full font-display text-base font-semibold tabular-nums', isToday ? 'bg-slate-900 text-white' : 'text-slate-800')}>
                    {d.day}
                  </span>
                </div>
              );
            })}

            <div className="relative" style={{ height: GRID_H }}>
              {hours.map((m, i) =>
                m % 60 === 0 && i > 0 ? (
                  <span key={m} className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-slate-400" style={{ top: i * SLOT_PX }}>
                    {String(m / 60).padStart(2, '0')}:00
                  </span>
                ) : null,
              )}
            </div>

            {days.map((d, di) => (
              <div key={d.iso} className={cn('relative', d.iso === today && 'bg-slate-50/70')} style={{ height: GRID_H }}>
                {hours.map((m, i) =>
                  m % 60 === 0 ? <div key={m} className="absolute inset-x-0 border-t border-slate-100" style={{ top: i * SLOT_PX }} /> : null,
                )}
                <div className="absolute inset-y-0 left-0 border-l border-slate-100" />

                {nowDate === d.iso && nowMin >= START_MIN && nowMin <= END_MIN && (
                  <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: ((nowMin - START_MIN) / SLOT_MIN) * SLOT_PX }}>
                    <span className="-ml-1 h-2 w-2 rounded-full bg-rose-500" />
                    <span className="h-px flex-1 bg-rose-500" />
                  </div>
                )}

                {byDay[di].map(({ card, top, height, lane, lanes }) => {
                  const item = card.item;
                  const g = GOAL_STYLES[item ? dominantGoal(item.value) : 'neutral'];
                  const quiet = !item || item.fixed; // commitments and fixed-time events are paler
                  const rejected = item?.decision === 'rejected';
                  const accepted = item?.decision === 'accepted';
                  const tag = item && item.change_tag !== 'UNCHANGED' ? item.change_tag : undefined;
                  const Icon = accepted ? Check : quiet ? Lock : Sparkles;
                  return (
                    <button
                      key={card.key}
                      type="button"
                      data-item-card
                      onClick={(e) => openCard(card, e.currentTarget)}
                      aria-label={`${card.title}, ${rangeLabel(card.start, card.end)}`}
                      className={cn(
                        'absolute overflow-hidden rounded-lg border-l-[3px] px-2 py-1 text-left text-xs leading-tight transition-[box-shadow,transform] duration-150 hover:-translate-y-px hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-900',
                        quiet ? g.softer : g.soft,
                        rejected && 'opacity-50',
                      )}
                      style={{
                        top: top + 1,
                        height,
                        left: `calc(${(lane / lanes) * 100}% + 3px)`,
                        width: `calc(${100 / lanes}% - 6px)`,
                        borderLeftColor: g.hex,
                      }}
                    >
                      <span className="flex items-start gap-1 pr-10">
                        <Icon className={cn('mt-px h-3 w-3 shrink-0', accepted ? 'text-green-700' : 'opacity-50')} aria-hidden />
                        <span className={cn('font-semibold', rejected && 'line-through')}>{card.title}</span>
                      </span>
                      {height >= 50 && (
                        <span className="mt-0.5 [display:block] tabular-nums opacity-70">
                          {card.start.slice(11, 16)}–{card.end.slice(11, 16)}
                        </span>
                      )}
                      {tag && (
                        <span className={cn('absolute right-1 top-1 rounded-full px-1.5 py-px text-[9px] font-bold', CHANGE_TAG_STYLES[tag])}>
                          {tag}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {open && (
          <div
            ref={popRef}
            role="dialog"
            aria-label={open.card.title}
            className="absolute z-30 w-[340px] animate-pop rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-slate-900/10"
            style={{ left: open.left, top: open.top }}
          >
            <button onClick={() => setOpen(null)} className="absolute right-3 top-3 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close details">
              <X className="h-4 w-4" />
            </button>
            {open.card.item ? <ItemDetails item={open.card.item} /> : <CommitmentDetails card={open.card} />}
          </div>
        )}
      </div>
    </section>
  );
}

/** Phone view: one block per day with the sessions in time order (the week grid needs a wide screen). */
function AgendaView({ days, byDay, today }: { days: { iso: string; label: string; day: number }[]; byDay: Placed[][]; today: string }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const time = (iso: string) => iso.slice(11, 16);
  return (
    <div className="space-y-5 p-4 md:hidden">
      {days.map((d, i) => {
        const cards = byDay[i].map((p) => p.card);
        return (
          <div key={d.iso}>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              {d.label} {d.day}
              {d.iso === today && <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">Today</span>}
            </h3>
            {cards.length === 0 ? (
              <p className="mt-1 text-xs text-slate-400">Nothing planned</p>
            ) : (
              <ul className="mt-2 list-none space-y-2 pl-0">
                {cards.map((c) => {
                  const dot = c.item ? GOAL_STYLES[dominantGoal(c.item.value)].dot : 'bg-slate-400';
                  const open = openKey === c.key;
                  return (
                    <li key={c.key} className="overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-900/5">
                      <button type="button" aria-expanded={open} onClick={() => setOpenKey(open ? null : c.key)}
                        className="flex w-full items-center gap-3 border-0 bg-transparent p-3 text-left">
                        <span className={cn('h-9 w-1 shrink-0 rounded-full', dot)} />
                        <span className="min-w-0 flex-1">
                          <span className={cn('flex items-center gap-1.5 text-sm font-semibold text-slate-900', c.item?.decision === 'rejected' && 'line-through')}>
                            {c.commitment && <Lock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden />}
                            {c.item?.decision === 'accepted' && <Check className="h-3.5 w-3.5 shrink-0 text-green-700" aria-hidden />}
                            <span className="min-w-0 break-words">{c.title}</span>
                          </span>
                          <span className="text-xs tabular-nums text-slate-500">{time(c.start)}–{time(c.end)}</span>
                        </span>
                      </button>
                      {open && (
                        <div className="border-t border-slate-200/70 bg-white p-4">
                          {c.item ? <ItemDetails item={c.item} /> : <CommitmentDetails card={c} />}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ItemDetails({ item }: { item: ScheduledItem }) {
  const g = GOAL_STYLES[dominantGoal(item.value)];
  const tag = item.change_tag !== 'UNCHANGED' ? item.change_tag : undefined;
  return (
    <>
      <div className="flex items-center gap-2 pr-6">
        <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', g.dot)} />
        <h3 className="font-display text-base font-semibold text-slate-900">{item.title}</h3>
        {tag && <span className={cn('rounded-full px-1.5 py-px text-[10px] font-bold', CHANGE_TAG_STYLES[tag])}>{tag}</span>}
      </div>
      <ul className="mt-1 text-xs tabular-nums text-slate-500">
        {item.sessions.map((s) => <li key={s.start}>{rangeLabel(s.start, s.end)}</li>)}
      </ul>
      <p className="mt-3 text-sm leading-relaxed text-slate-700">{item.explanation}</p>
      <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
          Suggested by {item.source_agents.map((a) => SOURCE_LABELS[a] ?? a).join(' and ')}
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">{item.fixed ? 'Fixed time' : 'Can be moved'}</span>
        {item.decision !== 'pending' && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">You {item.decision} this</span>}
        {item.location && <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-slate-700"><MapPin className="h-3 w-3" />{item.location}</span>}
      </div>
      {item.resource_url && (
        <a href={item.resource_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline">
          Open resource <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
    </>
  );
}

function CommitmentDetails({ card }: { card: Card }) {
  return (
    <>
      <div className="flex items-center gap-2 pr-6">
        <Lock className="h-4 w-4 shrink-0 text-slate-500" />
        <h3 className="font-display text-base font-semibold text-slate-900">{card.title}</h3>
      </div>
      <p className="mt-1 text-xs tabular-nums text-slate-500">{rangeLabel(card.start, card.end)}</p>
      <p className="mt-3 text-sm leading-relaxed text-slate-700">
        A fixed commitment from your profile. Nothing else is planned here.
      </p>
    </>
  );
}
