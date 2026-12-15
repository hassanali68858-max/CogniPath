"use client";

import { Loader2, Save, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";

import { errorText, useToast } from "@/components/Toast";
import { useUser } from "@/components/UserProvider";
import { api } from "@/lib/api";
import { type EventPreferences, eventApi } from "@/lib/event";

const EMPTY: EventPreferences = {
  topics: [],
  locations: [],
  languages: ["en"],
  attendance: "any",
  require_language: true,
  require_attendance: false,
  nightly_matching: false,
  auto_publish: false,
};
const toList = (text: string) => text.split(",").map((s) => s.trim()).filter(Boolean);

/**
 * What the Event Agent should look for. First visit: the form starts from the shared profile
 * (interests, languages, city) so the student does not type the same things twice.
 */
export function PreferencesCard({ onSaved }: { onSaved: () => void }) {
  const { userId } = useUser();
  const toast = useToast();
  const [prefs, setPrefs] = useState<EventPreferences>(EMPTY);
  const [topics, setTopics] = useState("");
  const [locations, setLocations] = useState("");
  const [languages, setLanguages] = useState("en");
  const [saved, setSaved] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let p: EventPreferences | null = null;
      try {
        p = await eventApi.getPreferences(userId);
      } catch (e) {
        toast("error", "Could not load event preferences", errorText(e));
      }
      let start = p ?? EMPTY;
      if (!p) {
        const shared = await api.getStudentProfile(userId).catch(() => null);
        if (shared) {
          start = {
            ...EMPTY,
            topics: shared.interests,
            locations: shared.city ? [shared.city] : [],
            languages: shared.languages.length ? shared.languages : ["en"],
          };
        }
      }
      if (cancelled) return;
      setPrefs(start);
      setTopics(start.topics.join(", "));
      setLocations(start.locations.join(", "));
      setLanguages(start.languages.join(", "));
      setSaved(!!p);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function save() {
    setSaving(true);
    try {
      const body: EventPreferences = {
        ...prefs,
        topics: toList(topics),
        locations: toList(locations),
        languages: toList(languages).map((l) => l.toLowerCase()),
      };
      await eventApi.savePreferences(userId, body);
      setPrefs(body);
      setSaved(true);
      toast("success", "Event preferences saved", "Now ask the agent to find events.");
      onSaved();
    } catch (e) {
      toast("error", "Could not save", errorText(e));
    } finally {
      setSaving(false);
    }
  }

  const flag = (key: "require_language" | "require_attendance" | "nightly_matching" | "auto_publish", label: string, hint: string) => (
    <label className="row" style={{ alignItems: "flex-start", gap: 10 }}>
      <input type="checkbox" checked={prefs[key]} onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked })} style={{ marginTop: 3 }} />
      <span>
        <b style={{ fontSize: 13 }}>{label}</b>
        <span className="field-hint" style={{ display: "block" }}>{hint}</span>
      </span>
    </label>
  );

  return (
    <section className="card">
      <div className="card-head">
        <SlidersHorizontal size={18} className="muted" />
        <div className="grow">
          <h2>What events do you want?</h2>
          <p>{saved === false ? "Not saved yet. Started from your profile." : "Saved. Change anything and save again."}</p>
        </div>
      </div>

      <div className="fields">
        <label className="field">
          <span className="field-label">Topics</span>
          <input value={topics} placeholder="e.g. music, startups, sports" onChange={(e) => setTopics(e.target.value)} />
          <span className="field-hint">Comma separated</span>
        </label>
        <label className="field">
          <span className="field-label">Places</span>
          <input value={locations} placeholder="e.g. Jyväskylä" onChange={(e) => setLocations(e.target.value)} />
          <span className="field-hint">Cities you can reach</span>
        </label>
        <label className="field">
          <span className="field-label">Languages</span>
          <input value={languages} placeholder="en, fi" onChange={(e) => setLanguages(e.target.value)} />
          <span className="field-hint">Language codes of events you can follow</span>
        </label>
      </div>

      <div className="field" style={{ marginTop: 14 }}>
        <span className="field-label">Attendance</span>
        <div className="segmented">
          {([["any", "Any"], ["in_person", "In person"], ["online", "Online"]] as const).map(([v, label]) => (
            <button key={v} type="button" className={prefs.attendance === v ? "on" : ""} onClick={() => setPrefs({ ...prefs, attendance: v })}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
        {flag("require_language", "Only events in my languages", "Hard filter: skip events in a language you did not list.")}
        {flag("require_attendance", "Only my attendance type", "Hard filter: skip events that are not online / in person as chosen above.")}
        {flag("nightly_matching", "Match every night", "The agent re-scores the catalog each night.")}
        {flag("auto_publish", "Send good matches to my planner automatically", "Otherwise you choose which ones go to the Planner.")}
      </div>

      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn primary" onClick={save} disabled={saving || saved === null}>
          {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
          Save preferences
        </button>
      </div>
    </section>
  );
}
