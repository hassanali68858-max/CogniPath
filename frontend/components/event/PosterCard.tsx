"use client";

import { ImageUp, Loader2 } from "lucide-react";
import { Opt, Req } from "@/components/FieldMark";
import { Switch } from "@/components/Switch";
import { useState } from "react";

import { errorText, useToast } from "@/components/Toast";
import { useUser } from "@/components/UserProvider";
import { type PosterResult, eventApi } from "@/lib/event";

/** Photo of a notice board or poster: the agent reads the events on it and scores them for you. */
export function PosterCard({ onDone, onResult, hasPrefs }: { onDone: () => void; onResult: (r: PosterResult | null) => void; hasPrefs: boolean }) {
  const { userId } = useUser();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [share, setShare] = useState(false);
  const [mode, setMode] = useState<"quick" | "slow">("quick");
  const [busy, setBusy] = useState(false);

  async function analyse() {
    if (!file) return;
    setBusy(true);
    onResult(null);
    try {
      const r = await eventApi.analysePoster(userId, file, share, mode);
      onResult(r);
      const fit = r.events.filter((e) => e.decision === "recommend" || e.decision === "consider").length;
      toast("success", "Poster read", `${r.extracted_count} events found, ${fit} fit you.`);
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

      <div className="field">
        <label htmlFor="poster-file" className="field-label">Poster photo<Req /></label>
        <input id="poster-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </div>

      <div className="field" style={{ marginTop: 12 }}>
        <span className="field-label">Reading mode<Opt /></span>
        <div className="segmented">
          <button type="button" className={mode === "quick" ? "on" : ""} onClick={() => setMode("quick")}>Quick</button>
          <button type="button" className={mode === "slow" ? "on" : ""} onClick={() => setMode("slow")}>Thorough (about 10 min)</button>
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <Switch checked={share} onChange={setShare} label="Share Globally" />
      </div>

      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn primary" onClick={analyse} disabled={!file || busy || !hasPrefs}>
          {busy ? <Loader2 size={16} className="spin" /> : <ImageUp size={16} />}
          Read poster
        </button>
        {!hasPrefs && <span className="field-hint">Your event preferences are being set up from your profile. One moment.</span>}
      </div>
    </section>
  );
}
