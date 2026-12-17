"use client";

import { useEffect, useRef } from "react";

import { addDays, datePart, minutesOfDay, timePart, weekday } from "@/lib/format";
import { SOURCE_LABELS } from "@/lib/cognipath/theme";
import type { BusyBlock, PlanItem } from "@/lib/types";

const PX_PER_MIN = 1.15; // 30 minutes = about 34 px, enough for a title line and a time line
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Props = {
  horizonStart: string; // YYYY-MM-DD
  days: number;
  week: number; // 0-based
  items: PlanItem[];
  busy: BusyBlock[];
  fromHour: number;
  toHour: number;
  selected?: string | null;
  tags?: Record<string, "NEW" | "MOVED">;
  onSelect?: (itemId: string) => void;
};

type Block = {
  key: string;
  day: number;
  start: string;
  end: string;
  label: string;
  cls: string;
  itemId?: string;
  tag?: string;
  source?: string; // which agent suggested it, shown in the hover text
};

/** One week: days as columns, hours as rows; plan sessions and busy time as blocks. */
export function WeekCalendar({ horizonStart, days, week, items, busy, fromHour, toHour, selected, tags, onSelect }: Props) {
  const firstMin = fromHour * 60;
  const height = (toHour - fromHour) * 60 * PX_PER_MIN;
  const dayIndex = (iso: string) => Math.round((Date.parse(datePart(iso)) - Date.parse(horizonStart)) / 86400000);

  const blocks: Block[] = [
    ...busy.map((b) => ({
      key: `busy-${b.start}-${b.title}`,
      day: dayIndex(b.start),
      start: b.start,
      end: b.end,
      label: b.title,
      cls: "busy",
    })),
    ...items.flatMap((it) =>
      it.sessions.map((s, i) => ({
        key: `${it.item_id}-${i}`,
        day: dayIndex(s.start),
        start: s.start,
        end: s.end,
        label: it.title,
        cls: `${it.source_agents[0] ?? "user"} ${it.decision}${selected === it.item_id ? " selected" : ""}`,
        itemId: it.item_id,
        tag: tags?.[it.proposal_id],
        source: it.source_agents.map((a) => (SOURCE_LABELS as Record<string, string>)[a] ?? a).join(" and "),
      })),
    ),
  ];

  const hours = Array.from({ length: toHour - fromHour + 1 }, (_, i) => fromHour + i).filter((h) => h < 24); // 00:00 ... 23:00
  const first = week * 7;

  // The calendar scrolls inside its card. Open it at the first activity of the week (07:00 if the week is empty),
  // not at midnight.
  const scrollRef = useRef<HTMLDivElement>(null);
  const weekStarts = blocks.filter((b) => b.day >= first && b.day < first + 7).map((b) => minutesOfDay(b.start));
  const earliest = weekStarts.length ? Math.min(...weekStarts) : 7 * 60;
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = Math.max(0, (earliest - firstMin) * PX_PER_MIN - 48);
  }, [week, earliest, firstMin]);

  return (
    <div className="cal-scroll" ref={scrollRef}>
      <div className="cal">
        <div className="cal-top">
          <div className="cal-head" style={{ borderLeft: "none" }} />
          {Array.from({ length: 7 }, (_, d) => {
            const day = addDays(horizonStart, first + d);
            const wd = weekday(day);
            return (
              <div className={`cal-head${wd >= 5 ? " weekend" : ""}`} key={d}>
                <span>{WEEKDAYS[wd]}</span>
                <b>{Number(day.slice(8, 10))}</b>
              </div>
            );
          })}
        </div>
        <div className="cal-body">
          <div className="cal-hours" style={{ height }}>
            {hours.map((h) => (
              <span key={h} style={{ top: (h - fromHour) * 60 * PX_PER_MIN }}>
                {String(h).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          {Array.from({ length: 7 }, (_, d) => {
            const idx = first + d;
            const wd = weekday(addDays(horizonStart, idx));
            return (
              <div
                key={d}
                className={`cal-day${idx >= days ? " outside" : ""}${wd >= 5 ? " weekend" : ""}`}
                style={{ height, backgroundSize: `100% ${60 * PX_PER_MIN}px` }}
              >
                {blocks
                  .filter((b) => b.day === idx)
                  .map((b) => {
                    const top = Math.max(0, (minutesOfDay(b.start) - firstMin) * PX_PER_MIN);
                    const bottom = Math.min(height, (minutesOfDay(b.end) - firstMin) * PX_PER_MIN);
                    const tagEl = b.tag ? <span className={`tag ${b.tag.toLowerCase()}`}>{b.tag}</span> : null;
                    const h = bottom - top;
                    const short = h < 30; // under about 25 minutes: title only
                    const compact = h < 50; // under about 45 minutes: one-line title, time under it
                    return (
                      <div
                        key={b.key}
                        className={`block ${b.cls}${short ? " short" : ""}${compact ? " compact" : ""}`}
                        style={{ top, height: Math.max(16, bottom - top - 2) }}
                        title={`${b.label} · ${timePart(b.start)}–${timePart(b.end)}${b.source ? ` · ${b.source}` : ""}${b.tag ? ` · ${b.tag}` : ""}`}
                        onClick={() => b.itemId && onSelect?.(b.itemId)}
                      >
                        <b>
                          {(!compact || short) && tagEl}
                          {b.label}
                        </b>
                        {!short && (
                          <span className="t">
                            {compact && tagEl}
                            {timePart(b.start)}–{timePart(b.end)}
                          </span>
                        )}
                      </div>
                    );
                  })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
