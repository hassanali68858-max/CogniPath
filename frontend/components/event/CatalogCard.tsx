"use client";

import { ChevronLeft, ChevronRight, Download, ExternalLink, Languages, Loader2, MapPin } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { EventLine } from "@/components/event/RecommendationsCard";
import type { useEventImport } from "@/components/event/useEventImport";
import { errorText, useToast } from "@/components/Toast";
import { type CatalogPage, type EventInfo, eventApi, isUpcoming } from "@/lib/event";

const PAGE = 20; // events per page
const FETCH = 200; // for "Only <area>": events per request (the most the Event Agent allows)
const MAX_PAGES = 5; // so at most 1000 events are read for the area view
const DEFAULT_COUNT = "10";

type Row = CatalogPage["events"][number];

const ago = (iso: string) => {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (min < 2) return "just now";
  if (min < 90) return `${min} minutes ago`;
  const h = Math.round(min / 60);
  return h < 36 ? `${h} hours ago` : `${Math.round(h / 24)} days ago`;
};

const isNear = (e: EventInfo, places: string[]) =>
  places.some((p) => [e.city, e.venue].some((x) => x && x.toLowerCase().includes(p.toLowerCase())));
const byStart = (a: Row, b: Row) => (a.event.start ?? "9999").localeCompare(b.event.start ?? "9999");

/**
 * All events the Event Agent has collected. "All areas" (the default) is read from the server one page at a
 * time (GET /events?limit=20&offset=...). "Only <area>" cannot be filtered by the server, so it reads up to
 * 1000 events once, keeps the upcoming ones in your area, and pages them here with the same buttons.
 * Also holds the "Get events" import (how many, progress, result).
 */
export function CatalogCard({
  places,
  reloadKey,
  imp,
  finding,
}: {
  places: string[];
  reloadKey: number; // change it to read the list again (page 1)
  imp: ReturnType<typeof useEventImport>;
  finding: boolean; // the agent is scoring events right now
}) {
  const toast = useToast();
  const [everywhere, setEverywhere] = useState(true);
  const [page, setPage] = useState(0); // 0-based
  const [serverRows, setServerRows] = useState<Row[]>([]);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [areaRows, setAreaRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState(DEFAULT_COUNT);
  const [countError, setCountError] = useState<string | null>(null);

  const hasPlaces = places.length > 0;
  const local = hasPlaces && !everywhere;
  const area = places.join(", ");
  const upd = imp.state;

  // A new list (after an import or a poster) starts again at page 1.
  useEffect(() => {
    setPage(0);
  }, [reloadKey, local]);

  // "All areas": one page from the server.
  useEffect(() => {
    if (local) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    eventApi
      .catalog(PAGE, page * PAGE)
      .then((p) => {
        if (cancelled) return;
        setServerTotal(p.total);
        setServerRows([...p.events].sort(byStart));
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [local, page, reloadKey]);

  // "Only <area>": read everything once (up to 1000), filter and sort here.
  useEffect(() => {
    if (!local) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const rows: Row[] = [];
        for (let i = 0; i < MAX_PAGES; i++) {
          const p = await eventApi.catalog(FETCH, i * FETCH);
          if (cancelled) return;
          setServerTotal(p.total);
          rows.push(...p.events);
          if (rows.length >= p.total) break;
        }
        if (!cancelled) setAreaRows(rows);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [local, reloadKey]);

  const nearRows = useMemo(
    () => areaRows.filter(({ event }) => isUpcoming(event) && isNear(event, places)).sort(byStart),
    [areaRows, places],
  );

  const total = local ? nearRows.length : (serverTotal ?? 0);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const rows = local ? nearRows.slice(page * PAGE, page * PAGE + PAGE) : serverRows;

  // "Get events": how many events to read (empty = all).
  const waiting = !!upd?.nextAllowedAt && Date.parse(upd.nextAllowedAt) > Date.now();
  const fullImport = count.trim() === "";
  const blockedByWait = fullImport && waiting;
  async function getEvents() {
    let limit: number | null = null;
    if (!fullImport) {
      const n = Number(count);
      if (!Number.isInteger(n) || n < 1 || n > 1000) {
        setCountError("Enter a whole number from 1 to 1000, or leave it empty to get all events.");
        return;
      }
      limit = n;
    }
    setCountError(null);
    try {
      await imp.start(limit);
    } catch (e) {
      toast("error", "Could not get the events", errorText(e));
    }
  }

  const busy = imp.importing;
  const counts = upd?.lastCounts;

  return (
    <section className="card">
      <div className="card-head">
        <MapPin size={18} className="muted" />
        <div className="grow">
          <h2>All events</h2>
          <p>
            {local ? (
              <>Upcoming events in {area}, from the Keski-Suomi event listings ({total} event{total === 1 ? "" : "s"}).</>
            ) : (
              <>Events from the Keski-Suomi event listings{serverTotal !== null && <> ({serverTotal} event{serverTotal === 1 ? "" : "s"})</>}.</>
            )}
          </p>
        </div>
        {hasPlaces && (
          <button className="btn small" onClick={() => setEverywhere(!everywhere)}>
            {everywhere ? `Only ${area}` : "Show all areas"}
          </button>
        )}
      </div>

      {upd?.configured && (
        <div style={{ margin: "4px 0 14px" }}>
          <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <label htmlFor="get-count" className="field-label" style={{ margin: 0 }}>How many events</label>
              <input
                id="get-count"
                type="number"
                min={1}
                max={1000}
                step={1}
                inputMode="numeric"
                placeholder="All"
                value={count}
                onChange={(e) => { setCount(e.target.value); setCountError(null); }}
                disabled={busy}
                style={{ width: 120 }}
                aria-describedby="get-count-hint"
              />
            </div>
            <button
              className="btn"
              onClick={getEvents}
              disabled={busy || finding || blockedByWait}
              title={blockedByWait ? "The events were updated recently. Try a small number, or try again later." : "Read the Keski-Suomi event listings"}
            >
              {busy ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
              {busy ? "Getting events…" : "Get events"}
            </button>
          </div>
          {countError && <p role="alert" className="small" style={{ color: "var(--bad)", margin: "6px 0 0" }}>{countError}</p>}
          <p id="get-count-hint" className="field-hint" style={{ marginTop: 6 }}>
            {busy
              ? imp.slow
                ? "Still working. This is taking longer than usual. If nothing changes soon, ask the team to check that the Event Agent's worker is running."
                : "Reading the event listings. This can take a few minutes; the list refreshes by itself when it is done."
              : blockedByWait
                ? "All events were read recently. You can read them all again after a few hours, or enter a small number to try it now."
                : "The number counts events already stored, so 10 when 10 events are already stored may add nothing new. Leave it empty to get all events (this can take a few minutes)."}
            {!busy && upd.lastUpdated && <> Last updated {ago(upd.lastUpdated)}{counts && upd.lastStatus !== "failed" ? `: ${counts.inserted} new, ${counts.updated} changed` : ""}.</>}
            {!busy && !upd.lastUpdated && " Not updated yet."}
          </p>
        </div>
      )}

      {error && <p role="alert" className="small" style={{ color: "var(--bad)" }}>{error}</p>}

      {busy && (
        <p className="small" style={{ display: "flex", alignItems: "center", gap: 8, margin: "0 0 10px" }} role="status">
          <Loader2 size={14} className="spin" /> Getting events…
        </p>
      )}

      {!error && !loading && rows.length === 0 && (
        <p className="small muted">
          {local ? `No upcoming events found in ${area} yet. Try "Show all areas", or check back soon.` : "No events to show yet. Please check back soon."}
        </p>
      )}
      {!hasPlaces && !loading && (
        <p className="small muted">Add your city in Settings, and you can show only the events near you.</p>
      )}

      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10, opacity: loading || busy ? 0.55 : 1 }} aria-busy={loading || busy}>
        {rows.map(({ id, event: e }) => (
          <li key={id} style={{ display: "flex", gap: 12, alignItems: "flex-start", borderTop: "1px solid var(--border)", paddingTop: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <b>{e.title}</b>
                {!isUpcoming(e) && <span className="chip">Ended</span>}
              </div>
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

      {total > 0 && (
        <nav className="row" style={{ marginTop: 14, gap: 10, flexWrap: "wrap", alignItems: "center" }} aria-label="Event pages">
          <button className="btn small" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0 || loading}>
            <ChevronLeft size={14} /> Previous
          </button>
          <span className="small muted" aria-live="polite">
            Page {page + 1} of {pages} · {total} event{total === 1 ? "" : "s"}
          </span>
          <button className="btn small" onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1 || loading}>
            Next <ChevronRight size={14} />
          </button>
        </nav>
      )}
    </section>
  );
}
