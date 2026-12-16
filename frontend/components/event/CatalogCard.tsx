"use client";

import { ExternalLink, Languages, Loader2, MapPin } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { EventLine } from "@/components/event/RecommendationsCard";
import { type CatalogPage, type EventInfo, eventApi } from "@/lib/event";

const FETCH = 200; // events per request (the most the Event Agent allows)
const MAX_PAGES = 5; // so at most 1000 events are read
const SHOW = 40; // events shown before "Show more"

type Row = CatalogPage["events"][number];

const isUpcoming = (e: EventInfo) => {
  const t = Date.parse(e.end ?? e.start ?? "");
  return Number.isNaN(t) || t >= Date.now() - 86_400_000;
};
const isNear = (e: EventInfo, places: string[]) =>
  places.some((p) => [e.city, e.venue].some((x) => x && x.toLowerCase().includes(p.toLowerCase())));

/** Upcoming events in the student's area (from the Keski-Suomi event listings). "Show all areas" lists everything. */
export function CatalogCard({ places }: { places: string[] }) {
  const [all, setAll] = useState<Row[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [everywhere, setEverywhere] = useState(false);
  const [shown, setShown] = useState(SHOW);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows: Row[] = [];
        for (let page = 0; page < MAX_PAGES; page++) {
          const p = await eventApi.catalog(FETCH, page * FETCH);
          if (cancelled) return;
          setTotal(p.total);
          rows.push(...p.events);
          if (rows.length >= p.total) break;
        }
        if (!cancelled) setAll(rows);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const local = places.length > 0 && !everywhere;
  const rows = useMemo(
    () =>
      all
        .filter(({ event }) => isUpcoming(event) && (!local || isNear(event, places)))
        .sort((a, b) => (a.event.start ?? "9999").localeCompare(b.event.start ?? "9999")),
    [all, local, places],
  );
  const area = places.join(", ");

  return (
    <section className="card">
      <div className="card-head">
        <MapPin size={18} className="muted" />
        <div className="grow">
          <h2>{local ? "Happening around you" : "All upcoming events"}</h2>
          <p>
            {local
              ? <>Upcoming events in {area}, from the Keski-Suomi event listings.</>
              : <>Upcoming events from the Keski-Suomi event listings{total !== null && <> ({total} in total)</>}.</>}
          </p>
        </div>
        {places.length > 0 && (
          <button className="btn small" onClick={() => { setEverywhere(!everywhere); setShown(SHOW); }}>
            {everywhere ? `Only ${area}` : "Show all areas"}
          </button>
        )}
      </div>

      {error && <p role="alert" className="small" style={{ color: "var(--bad)" }}>{error}</p>}
      {!error && !loading && rows.length === 0 && (
        <p className="small muted">
          {local ? `No upcoming events found in ${area} yet. Try "Show all areas", or check back soon.` : "No events to show yet. Please check back soon."}
        </p>
      )}
      {places.length === 0 && !loading && (
        <p className="small muted">Add your city in Settings, and the events near you show up here.</p>
      )}

      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        {rows.slice(0, shown).map(({ id, event: e }) => (
          <li key={id} style={{ display: "flex", gap: 12, alignItems: "flex-start", borderTop: "1px solid var(--border)", paddingTop: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>{e.title}</b>
              <EventLine e={e} />
              {e.languages.length > 0 && (
                <span className="small muted" style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 2 }}>
                  <Languages size={12} />
                  {e.languages.join(", ").toUpperCase()}
                </span>
              )}
            </div>
            {e.url && (
              <a className="icon-btn" href={e.url} target="_blank" rel="noreferrer" aria-label={`Open ${e.title}`} title="Open event page">
                <ExternalLink size={15} />
              </a>
            )}
          </li>
        ))}
      </ul>

      {loading && <Loader2 size={18} className="spin" aria-label="Loading events" style={{ marginTop: 12 }} />}
      {!loading && rows.length > shown && (
        <div style={{ marginTop: 14 }}>
          <button className="btn small" onClick={() => setShown(shown + SHOW)}>Show more ({rows.length - shown} left)</button>
        </div>
      )}
    </section>
  );
}
