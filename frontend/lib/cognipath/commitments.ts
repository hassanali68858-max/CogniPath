// Lectures and work shifts. The Planner stores them as single dated blocks (busy_blocks);
// here a student adds them weekly ("Mon and Wed, 10-12, for 8 weeks") and we expand that into blocks.

import { addDays, datePart, timePart, weekday } from '@/lib/format';
import type { BusyBlock } from '@/lib/types';

/** A group of blocks with the same name, weekday and times: what the student thinks of as one commitment. */
export interface Series {
  key: string;
  title: string;
  weekday: number; // 0 = Monday
  start: string; // "HH:MM"
  end: string;
  count: number;
  first: string; // "YYYY-MM-DD"
  last: string;
}

export const mondayOf = (day: string) => addDays(day, -weekday(day));

const keyOf = (b: BusyBlock) => `${b.title}|${weekday(datePart(b.start))}|${timePart(b.start)}|${timePart(b.end)}`;

export function expandWeekly(input: { title: string; weekdays: number[]; start: string; end: string; from: string; weeks: number }): BusyBlock[] {
  const monday = mondayOf(input.from);
  const out: BusyBlock[] = [];
  for (let w = 0; w < input.weeks; w++) {
    for (const d of [...input.weekdays].sort((a, b) => a - b)) {
      const day = addDays(monday, w * 7 + d);
      out.push({ title: input.title.trim(), start: `${day}T${input.start}:00`, end: `${day}T${input.end}:00` });
    }
  }
  return out;
}

/** Add blocks, skipping any that already exist with the same name and times. */
export function addBlocks(existing: BusyBlock[], added: BusyBlock[]): BusyBlock[] {
  const seen = new Set(existing.map((b) => `${b.title}|${b.start.slice(0, 16)}|${b.end.slice(0, 16)}`));
  return [...existing, ...added.filter((b) => !seen.has(`${b.title}|${b.start.slice(0, 16)}|${b.end.slice(0, 16)}`))];
}

export function groupSeries(blocks: BusyBlock[]): Series[] {
  const map = new Map<string, Series>();
  for (const b of blocks) {
    const day = datePart(b.start);
    const key = keyOf(b);
    const cur = map.get(key);
    if (cur) {
      cur.count += 1;
      if (day < cur.first) cur.first = day;
      if (day > cur.last) cur.last = day;
    } else {
      map.set(key, { key, title: b.title, weekday: weekday(day), start: timePart(b.start), end: timePart(b.end), count: 1, first: day, last: day });
    }
  }
  return [...map.values()].sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
}

export const removeSeries = (blocks: BusyBlock[], key: string) => blocks.filter((b) => keyOf(b) !== key);
