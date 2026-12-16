"use client";

import { Languages, Loader2, MapPin, Play, Sparkles, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { LANGUAGES } from "@/components/account/fields";
import { errorText, useToast } from "@/components/Toast";
import { useUser } from "@/components/UserProvider";
import { api } from "@/lib/api";
import { type EventPreferences, eventApi } from "@/lib/event";

const LANGUAGE_NAME = new Map(LANGUAGES);
const languageName = (code: string) => LANGUAGE_NAME.get(code.toLowerCase()) ?? code.toUpperCase();

// The options that are not shown always have these values. The Event Agent team asks for nightly_matching and
// auto_publish to always be true: it then picks events every night and sends the recommended events to the Planner.
const FIXED = { attendance: "any", require_attendance: false, require_language: true, nightly_matching: true, auto_publish: true } as const;

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x.toLowerCase() === b[i].toLowerCase());

/**
 * What the Event Agent looks for. Shown as information only: it comes from the student's profile
 * (interests, city, languages), and is kept in sync with it automatically. It is changed in Settings.
 */
export function PreferencesCard({ onSaved, hasPrefs, running, busyText, onRun }: { onSaved: () => void; hasPrefs: boolean; running: boolean; busyText: string; onRun: () => void }) {
  const { userId } = useUser();
  const toast = useToast();
  const [prefs, setPrefs] = useState<EventPreferences | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let saved: EventPreferences | null = null;
      try {
        saved = await eventApi.getPreferences(userId);
      } catch (e) {
        toast("error", "Could not load your event preferences", errorText(e));
      }
      const profile = await api.getStudentProfile(userId).catch(() => null);
      if (cancelled) return;
      if (!profile) {
        setPrefs(saved); // no profile to compare with: show what is stored
        return;
      }
      const wanted: EventPreferences = {
        topics: profile.interests,
        locations: profile.city ? [profile.city] : [],
        languages: (profile.languages.length ? profile.languages : ["en"]).map((l) => l.toLowerCase()),
        ...FIXED,
      };
      setPrefs(wanted);
      // Keep the Event Agent's copy in step with the profile, without asking the student to press anything.
      const upToDate =
        saved &&
        same(saved.topics, wanted.topics) &&
        same(saved.locations, wanted.locations) &&
        same(saved.languages, wanted.languages) &&
        saved.attendance === "any" &&
        !saved.require_attendance &&
        saved.require_language &&
        saved.nightly_matching &&
        saved.auto_publish;
      if (!upToDate) {
        try {
          await eventApi.savePreferences(userId, wanted);
          if (!cancelled) onSaved();
        } catch (e) {
          if (!cancelled) toast("error", "Could not update your event preferences", errorText(e));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const chips = (items: string[], empty: string) =>
    items.length === 0 ? (
      <span className="small muted" style={{ display: "block", marginTop: 6 }}>{empty}</span>
    ) : (
      <div className="chips" style={{ marginTop: 6 }}>
        {items.map((t) => <span key={t} className="chip" style={{ textTransform: "capitalize" }}>{t}</span>)}
      </div>
    );

  return (
    <section className="card">
      <div className="card-head">
        <SlidersHorizontal size={18} className="muted" />
        <div className="grow">
          <h2>Your event preferences</h2>
          <p>Taken from your profile. Every night the agent picks events that fit you and sends the recommended events to your planner.</p>
        </div>
        <Link href="/settings" className="small" style={{ fontWeight: 600 }}>Edit in Settings</Link>
      </div>

      {prefs === null ? (
        <p className="small muted">Loading…</p>
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          <div>
            <span className="field-label" style={{ display: "flex", alignItems: "center", gap: 6 }}><Sparkles size={14} />Interests</span>
            {chips(prefs.topics, "None added yet. Add things you enjoy in Settings.")}
          </div>
          <div>
            <span className="field-label" style={{ display: "flex", alignItems: "center", gap: 6 }}><MapPin size={14} />Places</span>
            {chips(prefs.locations, "No city set. Add it in Settings to see events near you.")}
          </div>
          <div>
            <span className="field-label" style={{ display: "flex", alignItems: "center", gap: 6 }}><Languages size={14} />Languages</span>
            {chips(prefs.languages.map(languageName), "No languages set.")}
          </div>
        </div>
      )}

      <hr style={{ border: 0, borderTop: "1px solid var(--border)", margin: "18px 0" }} />

      <div className="row">
        <div className="grow">
          <h3>Find new events</h3>
          <p className="small muted">Scores the upcoming events (next 4 weeks) against your preferences and lists the best ones below. Needs events in the list: use “Get events” first if it is empty.</p>
        </div>
        <button className="btn" onClick={onRun} disabled={running || !hasPrefs} title={hasPrefs ? "" : "Your event preferences are being set up"}>
          {running ? <Loader2 size={16} className="spin" /> : <Play size={16} />}
          {running ? busyText : "Run Event Agent"}
        </button>
      </div>
    </section>
  );
}
