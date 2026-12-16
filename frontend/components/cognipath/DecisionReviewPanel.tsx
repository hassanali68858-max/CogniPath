'use client';

import { useState } from 'react';
import { Check, ChevronDown, Info, Loader2, Lock, RefreshCw, Undo2, X } from 'lucide-react';
import type { Commitment, Decision, DroppedView, ScheduledItem } from '@/lib/cognipath/types';
import { CHANGE_TAG_STYLES, GOAL_STYLES, SOURCE_LABELS, cn, dominantGoal } from '@/lib/cognipath/theme';
import { rangeLabel } from '@/lib/format';

interface Props {
  items: ScheduledItem[];
  dropped: DroppedView[];
  commitments: Commitment[];
  readOnly?: boolean; // this version was not chosen, or it was replaced
  busy?: boolean; // a request is running: disable the buttons
  onDecide: (itemId: string, decision: Decision) => void;
  onReplan: () => void;
  isReplanning?: boolean;
  className?: string;
}

const sources = (list: string[]) => list.map((a) => SOURCE_LABELS[a as keyof typeof SOURCE_LABELS] ?? a).join(' and ');

function Actions({ item, disabled, onDecide }: { item: ScheduledItem; disabled: boolean; onDecide: Props['onDecide'] }) {
  const btn = 'inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors sm:h-8 sm:w-8 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900 disabled:opacity-40';
  const d = item.decision;
  return (
    <div className="flex items-center gap-1">
      <button type="button" disabled={disabled} aria-pressed={d === 'accepted'} aria-label={`Accept ${item.title}`} title="Accept: keep this where it is when re-planning"
        onClick={() => onDecide(item.id, d === 'accepted' ? 'pending' : 'accepted')}
        className={cn(btn, d === 'accepted' ? 'bg-green-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-green-100 hover:text-green-700')}>
        <Check className="h-4 w-4" />
      </button>
      <button type="button" disabled={disabled} aria-pressed={d === 'rejected'} aria-label={`Reject ${item.title}`} title="Reject: never plan this again"
        onClick={() => onDecide(item.id, d === 'rejected' ? 'pending' : 'rejected')}
        className={cn(btn, d === 'rejected' ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-red-100 hover:text-red-700')}>
        <X className="h-4 w-4" />
      </button>
      {d !== 'pending' && (
        <button type="button" disabled={disabled} aria-label={`Undo decision on ${item.title}`} title="Undo" onClick={() => onDecide(item.id, 'pending')}
          className={cn(btn, 'text-slate-400 hover:bg-slate-100 hover:text-slate-700')}>
          <Undo2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function PlannedRow({ item, disabled, onDecide }: { item: ScheduledItem; disabled: boolean; onDecide: Props['onDecide'] }) {
  const [open, setOpen] = useState(false);
  const g = GOAL_STYLES[dominantGoal(item.value)];
  const first = item.sessions[0];
  const tag = item.change_tag !== 'UNCHANGED' ? item.change_tag : undefined;
  return (
    <li className="rounded-xl bg-white p-3 ring-1 ring-slate-900/5 transition-shadow hover:shadow-sm">
      <div className="flex items-center gap-3">
        <span className={cn('h-8 w-1 shrink-0 rounded-full', g.dot)} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className={cn('truncate text-sm font-semibold text-slate-900', item.decision === 'rejected' && 'line-through opacity-60')}>{item.title}</p>
            {tag && <span className={cn('shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold', CHANGE_TAG_STYLES[tag])}>{tag}</span>}
          </div>
          <p className="text-xs tabular-nums text-slate-500">
            {rangeLabel(first.start, first.end)}
            {item.sessions.length > 1 && ` + ${item.sessions.length - 1} more`}
          </p>
        </div>
        <Actions item={item} disabled={disabled} onDecide={onDecide} />
      </div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="mt-2 ml-4 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900">
        Why is this here? <ChevronDown className={cn('h-3 w-3 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="mt-2 ml-4 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
          <p>{item.explanation}</p>
          {item.sessions.length > 1 && (
            <ul className="mt-1.5 tabular-nums text-slate-500">
              {item.sessions.map((s) => <li key={s.start}>{rangeLabel(s.start, s.end)}</li>)}
            </ul>
          )}
          <p className="mt-1.5 text-slate-500">Suggested by {sources(item.source_agents)}</p>
        </div>
      )}
    </li>
  );
}

export default function DecisionReviewPanel({ items, dropped, commitments, readOnly, busy, onDecide, onReplan, isReplanning, className }: Props) {
  const [tab, setTab] = useState<'planned' | 'left'>('planned');
  const [showFixed, setShowFixed] = useState(false);
  const accepted = items.filter((i) => i.decision === 'accepted').length;
  const rejected = items.filter((i) => i.decision === 'rejected').length;
  const disabled = !!readOnly || !!busy;

  const tabBtn = (id: 'planned' | 'left', label: string, n: number) => (
    <button role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
      className={cn('rounded-full px-3 py-1.5 text-sm font-medium transition-colors', tab === id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
      {label} <span className={tab === id ? 'text-slate-300' : 'text-slate-400'}>{n}</span>
    </button>
  );

  return (
    <aside aria-label="Review decisions" className={cn('flex flex-col rounded-2xl bg-slate-100/70 ring-1 ring-slate-900/5', className)}>
      <div className="px-4 pt-5 sm:px-5">
        <h2 className="font-display text-lg font-semibold text-slate-900">Review your plan</h2>
        <p className="mt-0.5 text-sm text-slate-600">Accept what works, reject what does not, then re-plan.</p>
        <div role="tablist" className="mt-3 inline-flex rounded-full bg-white p-1 ring-1 ring-slate-900/5">
          {tabBtn('planned', 'Planned', items.length)}
          {tabBtn('left', 'Left out', dropped.length)}
        </div>
        {readOnly && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-white p-3 text-xs text-slate-600 ring-1 ring-slate-900/5">
            <Info className="mt-px h-3.5 w-3.5 shrink-0" />
            You chose another version of this plan, so this one is read-only. Switch back to the version you chose to keep editing.
          </p>
        )}
      </div>

      <div className="mt-4 flex-1 overflow-y-auto px-4 pb-4 sm:px-5 max-h-[60vh] lg:max-h-110">
        {tab === 'planned' ? (
          <>
            {items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">Nothing is planned in this version.</p>
            ) : (
              <ul className="space-y-2">
                {items.map((it) => <PlannedRow key={it.id} item={it} disabled={disabled} onDecide={onDecide} />)}
              </ul>
            )}
            {commitments.length > 0 && (
              <div className="mt-4">
                <button onClick={() => setShowFixed((s) => !s)} aria-expanded={showFixed}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900">
                  <Lock className="h-3 w-3" /> Fixed commitments ({commitments.length})
                  <ChevronDown className={cn('h-3 w-3 transition-transform', showFixed && 'rotate-180')} />
                </button>
                {showFixed && (
                  <ul className="mt-2 space-y-1.5">
                    {commitments.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-900/5">
                        <span className="truncate font-medium text-slate-800">{c.title}</span>
                        <span className="shrink-0 tabular-nums text-slate-500">{rangeLabel(c.start, c.end)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        ) : dropped.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">Everything the agents suggested fits in this plan.</p>
        ) : (
          <ul className="space-y-2">
            {dropped.map((d) => (
              <li key={d.proposal_id} className="rounded-xl bg-white p-3 ring-1 ring-slate-900/5">
                <p className="text-sm font-semibold text-slate-900">{d.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{d.explanation}</p>
                <p className="mt-1.5 text-xs text-slate-400">Suggested by {sources(d.source_agents)}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-b-2xl bg-white p-4 ring-1 ring-slate-900/5">
        <button type="button" onClick={onReplan} disabled={disabled}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition duration-150 hover:bg-slate-700 active:scale-[0.98] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900">
          {isReplanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {isReplanning ? 'Re-planning…' : 'Re-plan schedule'}
        </button>
        <p className="mt-2 text-center text-xs text-slate-500">
          {accepted + rejected === 0 ? 'No decisions yet' : `${accepted} accepted, ${rejected} rejected`}
        </p>
      </div>
    </aside>
  );
}
