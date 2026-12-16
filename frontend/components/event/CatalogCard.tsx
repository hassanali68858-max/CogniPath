"use client";

import { ExternalLink, Languages, Loader2, MapPin, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { EventLine } from "@/components/event/RecommendationsCard";
import { errorText, useToast } from "@/components/Toast";
import { type CatalogPage, type EventInfo, eventApi } from "@/lib/event";

const FETCH = 200; // events per request (the most the Event Agent allows)
const MAX_PAGES = 5; // so at most 1000 events are read
const SHOW = 40; // events shown before "Show more"

type Row = CatalogPage["events"][number];
type UpdateState = { configured: boolean; running: boolean; lastStatus: string | null; lastUpdated: string | null; nextAllowedAt: string | null };

const ago = (iso: string) => {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (min < 2) return "just now";
  if (min < 90) return `${min} minutes ago`;
  const h = Math.round(min / 60);
  return h < 36 ? `${h} hours ago` : `${Math.round(h / 24)} days ago`;
};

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
  const toast = useToast();
  const [upd, setUpd] = useState<UpdateState | null>(null);
  const [reload, setReload] = useState(0); // bump to read the catalog again

  // "Update events": ask the server to read the event listings again, then follow the run until it ends.
  const readUpdate = useCallback(async (method: "GET" | "POST"): Promise<UpdateState | null> => {
    const res = await fetch("/api/event-update", { method, cache: "no-store" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.detail ?? "Could not update the events.");
    return body as UpdateState;
  }, []);
  useEffect(() => {
    readUpdate("GET").then(setUpd, () => setUpd(null));
  }, [readUpdate]);
  useEffect(() => {
    if (!upd?.running) return;
    const timer = setInterval(() => {
      readUpdate("GET").then((s) => {
        if (!s) return;
        setUpd(s);
        if (!s.running) {
          setReload((n) => n + 1);
          toast(s.lastStatus === "failed" ? "error" : "success", s.lastStatus === "failed" ? "The update failed" : "Events updated", s.lastStatus === "failed" ? "Please try again later." : "The list now has the latest events.");
        }
      }, () => {});
    }, 6000);
    return () => clearInterval(timer);
  }, [upd?.running, readUpdate, toast]);
  async function update() {
    try {
      setUpd(await readUpdate("POST"));
    } catch (e) {
      toast("error", "Could not update the events", errorText(e));
    }
  }
  const waiting = !!upd?.nextAllowedAt && Date.parse(upd.nextAllowedAt) > Date.now();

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
  }, [reload]);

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
        {upd?.configured && (
          <button
            className="btn small"
            onClick={update}
            disabled={upd.running || waiting}
            title={waiting ? "The events were updated recently. Try again later." : "Read the event listings again"}
          >
            {upd.running ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
            {upd.running ? "Updating…" : "Update events"}
          </button>
        )}
        {places.length > 0 && (
          <button className="btn small" onClick={() => { setEverywhere(!everywhere); setShown(SHOW); }}>
            {everywhere ? `Only ${area}` : "Show all areas"}
          </button>
        )}
      </div>
      {upd?.configured && (
        <p className="field-hint" style={{ marginTop: -4, marginBottom: 10 }}>
          {upd.running
            ? "Reading the event listings. This can take a few minutes; the list refreshes by itself."
            : upd.lastUpdated
              ? `Last updated ${ago(upd.lastUpdated)}. You can update once every few hours.`
              : "Not updated yet. Press “Update events” to read the latest listings."}
        </p>
      )}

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
