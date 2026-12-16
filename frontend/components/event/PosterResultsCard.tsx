"use client";

import { X } from "lucide-react";

import type { PosterResult } from "@/lib/event";

import { EventLine } from "./RecommendationsCard";

type Row = PosterResult["events"][number];

const LABEL: Record<string, string> = { recommend: "Recommended", consider: "Worth a look" };

function Item({ e, showReason }: { e: Row; showReason: boolean }) {
  return (
    <li style={{ borderTop: "1px solid var(--border)", paddingTop: 10 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", justifyContent: "space-between" }}>
        <b style={{ minWidth: 0 }}>{e.title}</b>
        <span className="chip" style={{ flex: "none" }}>{LABEL[e.decision] ?? "Not a match"}</span>
      </div>
      <EventLine e={e} />
      {showReason && e.reason && <p className="small" style={{ margin: "4px 0 0" }}>{e.reason}</p>}
    </li>
  );
}

/** What was read from the poster: the events that fit your profile, and every event on the poster. */
export function PosterResultsCard({ result, onClear }: { result: PosterResult; onClear: () => void }) {
  const fits = result.events
    .filter((e) => e.decision === "recommend" || e.decision === "consider")
    .sort((a, b) => (a.decision === b.decision ? (b.score ?? 0) - (a.score ?? 0) : a.decision === "recommend" ? -1 : 1));

  return (
    <section className="card" aria-label="Events from your poster">
      <div className="card-head">
        <div className="grow">
          <h2>From your poster</h2>
          <p>
            We found {result.extracted_count} event{result.extracted_count === 1 ? "" : "s"} on it
            {result.shared_count > 0 && <>, and shared {result.shared_count} with other students</>}.
          </p>
        </div>
        <button className="icon-btn" onClick={onClear} aria-label="Hide the poster results" title="Hide"><X size={16} /></button>
      </div>

      {result.events.length === 0 ? (
        <p className="small muted">No events were found on this photo. Try a closer, clearer photo.</p>
      ) : (
        <div className="grid two">
          <div>
            <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>Fits your profile ({fits.length})</h3>
            {fits.length === 0 ? (
              <p className="small muted">None of the events on this poster fit your profile.</p>
            ) : (
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {fits.map((e, i) => <Item key={i} e={e} showReason />)}
              </ul>
            )}
          </div>
          <div>
            <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>All events on the poster ({result.events.length})</h3>
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
              {result.events.map((e, i) => <Item key={i} e={e} showReason={false} />)}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
