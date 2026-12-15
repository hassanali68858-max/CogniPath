"use client";

import { ImageUp, Loader2 } from "lucide-react";
import { useState } from "react";

import { errorText, useToast } from "@/components/Toast";
import { useUser } from "@/components/UserProvider";
import { type PosterResult, eventApi } from "@/lib/event";

import { EventLine } from "./RecommendationsCard";

/** Photo of a notice board or poster: the agent reads the events on it and scores them for you. */
export function PosterCard({ onDone, hasPrefs }: { onDone: () => void; hasPrefs: boolean }) {
  const { userId } = useUser();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [share, setShare] = useState(false);
  const [mode, setMode] = useState<"quick" | "slow">("quick");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PosterResult | null>(null);

  async function analyse() {
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await eventApi.analysePoster(userId, file, share, mode);
      setResult(r);
      toast("success", "Poster read", `${r.extracted_count} events found, ${r.recommendations.length} fit you.`);
      onDone();
    } catch (e) {
      toast("error", "Could not read the poster", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="card-head">
        <ImageUp size={18} className="muted" />
        <div className="grow">
          <h2>Read a poster</h2>
          <p>Upload a photo of a poster or notice board (JPEG, PNG or WebP, up to 10 MB).</p>
        </div>
      </div>

      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />

      <div className="field" style={{ marginTop: 12 }}>
        <span className="field-label">Reading mode</span>
        <div className="segmented">
          <button type="button" className={mode === "quick" ? "on" : ""} onClick={() => setMode("quick")}>Quick</button>
          <button type="button" className={mode === "slow" ? "on" : ""} onClick={() => setMode("slow")}>Thorough (about 10 min)</button>
        </div>
      </div>

      <label className="row" style={{ gap: 10, marginTop: 12 }}>
        <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
        <span className="small">Share the events I find with other students (adds them to the public catalog)</span>
      </label>

      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn primary" onClick={analyse} disabled={!file || busy || !hasPrefs}>
          {busy ? <Loader2 size={16} className="spin" /> : <ImageUp size={16} />}
          Read poster
        </button>
        {!hasPrefs && <span className="field-hint">Save your preferences first.</span>}
      </div>

      {result && (
        <div style={{ marginTop: 16, display: "grid", gap: 8 }}>
          <p className="small muted" style={{ margin: 0 }}>
            Found {result.extracted_count} event{result.extracted_count === 1 ? "" : "s"}.
          </p>
          {result.events.map((e, i) => (
            <div key={i} className="card" style={{ margin: 0, padding: 12 }}>
              <b>{e.title}</b>
              <EventLine e={e} />
              <p className="small" style={{ margin: "4px 0 0" }}>
                {e.decision === "recommend" ? "Strong match" : e.decision === "consider" ? "Maybe" : "Not for you"}
                {e.reason ? `: ${e.reason}` : ""}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
