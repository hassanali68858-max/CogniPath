"use client";

import { ExternalLink, Languages, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { EventLine } from "@/components/event/RecommendationsCard";
import { type CatalogPage, eventApi } from "@/lib/event";

const PAGE = 50;

/** Every event in the catalog, 50 at a time. */
export function CatalogCard() {
  const [rows, setRows] = useState<CatalogPage["events"]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((offset: number) => {
    setLoading(true);
    setError(null);
    eventApi
      .catalog(PAGE, offset)
      .then((p) => {
        setTotal(p.total);
        setRows((prev) => (offset === 0 ? p.events : [...prev, ...p.events]));
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => load(0), [load]);

  return (
    <section className="card">
      <div className="card-head">
        <div className="grow">
          <h2>All events</h2>
          <p>All upcoming events we found for you to browse{total !== null && <> ({total} in total)</>}.</p>
        </div>
      </div>

      {error && <p role="alert" className="small" style={{ color: "var(--bad)" }}>{error}</p>}
      {!error && !loading && rows.length === 0 && (
        <p className="small muted">No events to show yet. Please check back soon.</p>
      )}

      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        {rows.map(({ id, event: e }) => (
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
      {!loading && total !== null && rows.length < total && (
        <div style={{ marginTop: 14 }}>
          <button className="btn small" onClick={() => load(rows.length)}>
            Load more ({total - rows.length} left)
          </button>
        </div>
      )}
    </section>
  );
}
