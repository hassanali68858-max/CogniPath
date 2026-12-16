"use client";

import { Briefcase, Clock, Globe2, Laptop, Target, Wrench } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { COUNTRIES } from "@/components/account/fields";
import { errorText, useToast } from "@/components/Toast";
import { useUser } from "@/components/UserProvider";
import { api } from "@/lib/api";
import { type CareerProfile, careerApi } from "@/lib/career";

const COUNTRY_NAME = new Map(COUNTRIES);
const countryName = (code: string) => COUNTRY_NAME.get(code.toUpperCase()) ?? code.toUpperCase();

// Same choices as the Career Agent. Onboarding does not ask for these two, so they are chosen here.
const JOB_TYPES = ["full-time", "part-time", "internship", "thesis", "trainee"];
const WORK_MODES = ["any", "remote", "hybrid", "onsite"];

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x.toLowerCase() === b[i].toLowerCase());

/**
 * What the Career Agent looks for. Shown as information only: it comes from the student's profile
 * (target jobs, countries, skills), and is kept in sync with it automatically. It is changed in Settings.
 */
export function ProfileCard() {
  const { userId } = useUser();
  const toast = useToast();
  const [view, setView] = useState<{ roles: string[]; countries: string[]; skills: string[] } | null>(null);
  const [jobTypes, setJobTypes] = useState<string[]>(JOB_TYPES);
  const [workMode, setWorkMode] = useState("any");
  // The agent's current copy, so a click on a choice below saves everything else unchanged.
  const [base, setBase] = useState<CareerProfile | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved: CareerProfile | null = await careerApi.getProfile(userId).catch(() => null);
      const profile = await api.getStudentProfile(userId).catch(() => null);
      if (cancelled) return;
      if (saved?.job_types?.length) setJobTypes(saved.job_types);
      if (saved?.work_mode) setWorkMode(saved.work_mode);
      if (!profile) {
        setBase(saved);
        // No profile to read: show what the agent has stored.
        setView({
          roles: saved?.target_title ? [saved.target_title] : [],
          countries: saved?.countries ?? [],
          skills: [],
        });
        return;
      }
      const roles = profile.career.target_roles;
      const countries = profile.career.countries.map((c) => c.toUpperCase());
      setView({ roles, countries, skills: profile.career.skills });

      // Keep the Career Agent's copy in step with the profile, without asking the student to press anything.
      const wanted: CareerProfile = {
        target_title: roles[0] ?? "",
        countries,
        job_types: saved?.job_types?.length ? saved.job_types : JOB_TYPES,
        work_mode: saved?.work_mode || "any",
        interests: saved?.interests ?? [],
      };
      setBase(wanted);
      const upToDate = saved && saved.saved !== false && saved.target_title === wanted.target_title && same(saved.countries, wanted.countries) && saved.job_types.length > 0;
      if (!upToDate && (countries.length || roles.length || saved?.saved)) {
        try {
          await careerApi.saveProfile(userId, wanted);
        } catch (e) {
          if (!cancelled) toast("error", "Could not update your job preferences", errorText(e));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Job type and work mode are not in the profile, so they are chosen here and saved at once.
  async function change(patch: { job_types?: string[]; work_mode?: string }) {
    const next: CareerProfile = {
      target_title: base?.target_title ?? view?.roles[0] ?? "",
      countries: base?.countries ?? view?.countries ?? [],
      interests: base?.interests ?? [],
      job_types: jobTypes,
      work_mode: workMode,
      ...patch,
    };
    if (!next.job_types.length) return; // keep at least one job type
    setJobTypes(next.job_types);
    setWorkMode(next.work_mode);
    setBase(next);
    try {
      await careerApi.saveProfile(userId, next);
    } catch (e) {
      toast("error", "Could not save", errorText(e));
    }
  }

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
        <Target size={18} className="muted" />
        <div className="grow">
          <h2>Job preferences</h2>
          <p>
            What your CV cannot tell the agent.{" "}
            {profile.saved
              ? ""
              : profile.from_student_profile
                ? "Filled in from your student profile. Check it and press Save preferences."
                : "Nothing saved yet."}
          </p>
        </div>
      </div>

      <div className="fields">
        <label className="field">
          <span className="field-label">Target job title</span>
          <input
            value={profile.target_title}
            placeholder="e.g. Data Scientist"
            onChange={(e) => setProfile({ ...profile, target_title: e.target.value })}
          />
        </label>
        <label className="field">
          <span className="field-label">Countries</span>
          <input value={countries} placeholder="e.g. FI, SE" onChange={(e) => setCountries(e.target.value)} />
          <span className="field-hint">Comma separated country codes</span>
        </label>
      </div>

      <div className="field" style={{ marginTop: 14 }}>
        <span className="field-label">Job type</span>
        <div className="chips">
          {JOB_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              className={`chip${profile.job_types.includes(t) ? " career-on" : ""}`}
              onClick={() => toggleType(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <Link href="/settings" className="small" style={{ fontWeight: 600 }}>Edit in Settings</Link>
      </div>

      {view === null ? (
        <p className="small muted">Loading…</p>
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          <div>
            <span className="field-label" style={{ display: "flex", alignItems: "center", gap: 6 }}><Briefcase size={14} />Jobs you are aiming for</span>
            {chips(view.roles, "None added yet. Add them in Settings.")}
          </div>
          <div>
            <span className="field-label" style={{ display: "flex", alignItems: "center", gap: 6 }}><Globe2 size={14} />Countries</span>
            {chips(view.countries.map(countryName), "No country chosen. Add one in Settings to find jobs.")}
          </div>
          <div>
            <span className="field-label" style={{ display: "flex", alignItems: "center", gap: 6 }}><Wrench size={14} />Skills you already have</span>
            {chips(view.skills, "None added yet. Your CV adds skills too.")}
          </div>
          <div>
            <span className="field-label" style={{ display: "flex", alignItems: "center", gap: 6 }}><Clock size={14} />Job type</span>
            <div className="chips" style={{ marginTop: 6 }}>
              {JOB_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={jobTypes.includes(t)}
                  className={`chip${jobTypes.includes(t) ? " career-on" : ""}`}
                  onClick={() => change({ job_types: jobTypes.includes(t) ? jobTypes.filter((x) => x !== t) : [...jobTypes, t] })}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="field-label" style={{ display: "flex", alignItems: "center", gap: 6 }}><Laptop size={14} />Work mode</span>
            <div className="segmented" style={{ marginTop: 6 }}>
              {WORK_MODES.map((m) => (
                <button key={m} type="button" className={workMode === m ? "on" : ""} onClick={() => change({ work_mode: m })}>{m}</button>
              ))}
            </div>
            <span className="field-hint" style={{ display: "block", marginTop: 6 }}>These two are not in your profile, so you choose them here. They save when you click.</span>
          </div>
        </div>
      )}
    </section>
  );
}
