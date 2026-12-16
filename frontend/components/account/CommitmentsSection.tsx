'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

import { addBlocks, expandWeekly, groupSeries, removeSeries } from '@/lib/cognipath/commitments';
import { cn } from '@/lib/cognipath/theme';
import { dayLabel } from '@/lib/format';
import type { BusyBlock } from '@/lib/types';
import { ChoiceChips, Field, inputClass } from './fields';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKS = [4, 8, 12, 16];

interface Props {
  blocks: BusyBlock[];
  onChange: (blocks: BusyBlock[]) => void;
  from: string; // "YYYY-MM-DD": the week the first repeat falls in
}

export default function CommitmentsSection({ blocks, onChange, from }: Props) {
  const [title, setTitle] = useState('');
  const [days, setDays] = useState<string[]>([]);
  const [start, setStart] = useState('10:00');
  const [end, setEnd] = useState('12:00');
  const [weeks, setWeeks] = useState(8);
  const [error, setError] = useState<string | null>(null);
  const series = groupSeries(blocks);

  function add() {
    if (!title.trim()) return setError('Give it a name, for example "Databases lecture".');
    if (days.length === 0) return setError('Pick at least one day.');
    if (end <= start) return setError('It has to end after it starts.');
    setError(null);
    onChange(addBlocks(blocks, expandWeekly({ title, weekdays: days.map(Number), start, end, from, weeks })));
    setTitle('');
    setDays([]);
  }

  return (
    <div className="space-y-6">
      {series.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">
          Nothing added yet. Add your lectures, work shifts and anything else that is fixed, and the planner will plan around it.
        </p>
      ) : (
        <ul className="space-y-2" aria-label="Your fixed commitments">
          {series.map((s) => (
            <li key={s.key} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{s.title}</p>
                <p className="text-xs tabular-nums text-slate-600">
                  {WEEKDAYS[s.weekday]} {s.start}–{s.end}
                  {s.count > 1 ? `, ${s.count} weeks (${dayLabel(s.first)} to ${dayLabel(s.last)})` : `, ${dayLabel(s.first)} only`}
                </p>
              </div>
              <button type="button" aria-label={`Remove ${s.title} on ${WEEKDAYS[s.weekday]}`} onClick={() => onChange(removeSeries(blocks, s.key))}
                className="rounded-full p-2 text-slate-500 hover:bg-slate-200 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}

      <fieldset className="space-y-4 rounded-xl border border-slate-200 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-800">Add a weekly commitment</legend>
        <Field label="What is it?" htmlFor="c-title" required><input id="c-title" className={inputClass} value={title} placeholder="Databases lecture, café shift ..." onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Which days?" required>
          <ChoiceChips label="Days" options={WEEKDAYS.map((d, i) => [String(i), d])} value={days} onChange={setDays} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="From" htmlFor="c-start" required><input id="c-start" type="time" className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Until" htmlFor="c-end" required><input id="c-end" type="time" className={inputClass} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          <Field label="Repeat for" htmlFor="c-weeks" required>
            <select id="c-weeks" className={inputClass} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
              {WEEKS.map((w) => <option key={w} value={w}>{w} weeks</option>)}
            </select>
          </Field>
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="button" onClick={add} className={cn('inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700')}><Plus className="h-4 w-4" />Add</button>
        <p className="text-xs text-slate-500">Repeats cover the next {weeks} weeks. Come back to Settings to add more later.</p>
      </fieldset>
    </div>
  );
}
