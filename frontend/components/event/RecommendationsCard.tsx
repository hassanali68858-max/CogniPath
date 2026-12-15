"use client";

import { CalendarPlus, CircleCheckBig, ExternalLink, Loader2, MapPin, RefreshCw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { errorText, useToast } from "@/components/Toast";
import { useUser } from "@/components/UserProvider";
import { type EventInfo, type Recommendation, eventApi } from "@/lib/event";

export function when(e: EventInfo): string {
  if (!e.start) return e.time_note || "Time not given";
  const d = new Date(e.start);
  return d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function EventLine({ e }: { e: EventInfo }) {
  return (
    <div className="small muted" style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", marginTop: 2 }}>
      <span>{when(e)}</span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
        <MapPin size={12} />
        {e.online ? "Online" : [e.venue, e.city].filter(Boolean).join(", ") || "Place not given"}
      </span>
      {e.organizer && <span>{e.organizer}</span>}
    </div>
  );
}

const CRITERIA_LABEL: Record<string, string> = { interest: "Interest", language: "Language", attendance: "Online / in person", travel: "Travel" };

/** The events the agent picked for this student, with a button to send them to the Planner. */
export function RecommendationsCard({ refreshKey, hasPrefs }: { refreshKey: number; hasPrefs: boolean }) {
  const { userId } = useUser();
  const toast = useToast();
  const [rows, setRows] = useState<Recommendation[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [sending, setSending] = useState<string | null>(null);

  const load = useCallback(() => {
    eventApi.recommendations(userId).then(setRows, (e) => {
      setRows([]);
      toast("error", "Could not load recommendations", errorText(e));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  useEffect(load, [load, refreshKey]);

  async function find() {
    setFinding(true);
    try {
      const r = await eventApi.refresh(userId);
      setRows(r.recommendations);
      toast("success", "Events updated", `${r.recommendations.length} events fit you.`);
    } catch (e) {
      toast("error", "Could not find events", errorText(e));
    } finally {
      setFinding(false);
    }
  }

  async function send(ids?: string[]) {
    setSending(ids ? ids[0] : "all");
    try {
      const r = await eventApi.publish(userId, ids);
      toast("success", "Sent to your planner", `${r.published.length} new, ${r.unchanged.length} already there. Re-plan to see them in your calendar.`);
      load();
    } catch (e) {
      toast("error", "Could not send", errorText(e));
    } finally {
      setSending(null);
    }
  }

  const sendable = (rows ?? []).filter((r) => r.decision === "recommend" && r.delivery_status !== "published");

  return (
    <section className="card">
      <div className="card-head">
        <Sparkles size={18} className="muted" />
        <div className="grow">
          <h2>Events picked for you</h2>
          <p>Scored against your preferences. Only strong matches can go to the Planner.</p>
        </div>
        <button className="btn small" onClick={find} disabled={finding || !hasPrefs} title={hasPrefs ? "" : "Save your preferences first"}>
          {finding ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
          Find events
        </button>
      </div>

      {finding && <p className="field-hint">Reading the catalog and scoring events. This can take up to a minute.</p>}
      {rows === null && <p className="muted">Loading…</p>}
      {rows?.length === 0 && !finding && (
        <div className="empty">
          <h2>No events yet</h2>
          <p>{hasPrefs ? "Press “Find events” to let the agent score the catalog." : "Save your preferences first, then press “Find events”."}</p>
        </div>
      )}

      <div style={{ display: "grid", gap: 10 }}>
        {rows?.map((r) => (
          <article key={r.id} className="card" style={{ margin: 0, padding: 14 }}>
            <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <b>{r.event.title}</b>
                  <span className={`agent-badge ${r.decision === "recommend" ? "event" : "user"}`}>
                    {r.decision === "recommend" ? "Strong match" : "Maybe"} · {Math.round(r.score * 100)}%
                  </span>
                  {r.delivery_status === "published" && (
                    <span className="agent-badge tutor">
                      <CircleCheckBig size={12} /> In your planner
                    </span>
                  )}
                </div>
                <EventLine e={r.event} />
                <p className="small" style={{ margin: "6px 0 0" }}>{r.reason}</p>
                {r.criteria && Object.keys(r.criteria).length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }} aria-label="Why it fits">
                    {Object.entries(r.criteria).map(([k, v]) => (
                      <span key={k} className="chip" title={`${CRITERIA_LABEL[k] ?? k}: ${Math.round(v * 100)}%`}>
                        {CRITERIA_LABEL[k] ?? k} {Math.round(v * 100)}%
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="row" style={{ gap: 6 }}>
                {r.event.url && (
                  <a className="icon-btn" href={r.event.url} target="_blank" rel="noreferrer" aria-label="Open event page" title="Open event page">
                    <ExternalLink size={15} />
                  </a>
                )}
                {r.decision === "recommend" && r.delivery_status !== "published" && (
                  <button className="btn small" onClick={() => send([r.id])} disabled={sending !== null}>
                    {sending === r.id ? <Loader2 size={14} className="spin" /> : <CalendarPlus size={14} />}
                    Add to planner
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>

      {sendable.length > 1 && (
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary" onClick={() => send()} disabled={sending !== null}>
            {sending === "all" ? <Loader2 size={16} className="spin" /> : <CalendarPlus size={16} />}
            Send all {sendable.length} strong matches to my planner
          </button>
        </div>
      )}
    </section>
  );
}
