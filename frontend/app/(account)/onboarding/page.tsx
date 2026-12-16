'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { useSession } from 'next-auth/react';

import { Brand, ErrorNote } from '@/components/account/AuthShell';
import CommitmentsSection from '@/components/account/CommitmentsSection';
import { SECTIONS, STEPS, validateStep } from '@/components/account/fields';
import { useUser } from '@/components/UserProvider';
import { api } from '@/lib/api';
import { loadBlocks, saveStudent } from '@/lib/cognipath/account-save';
import { mondayOf } from '@/lib/cognipath/commitments';
import { cn, nowISO } from '@/lib/cognipath/theme';
import type { BusyBlock, StudentProfile } from '@/lib/types';

// Steps hidden from onboarding for now (not removed: Settings still shows every step in STEPS).
// To show them again in onboarding, delete 'time' and/or 'commitments' from this list.
//   'time'        = step 4, "Your time and limits"
//   'commitments' = step 5, "Lectures and work"
// Until the student sets them, the profile keeps its defaults (day 09:00-22:00, 3 h a day, no fixed commitments).
const HIDDEN_IN_ONBOARDING: string[] = []; // all steps are shown again (was ['time', 'commitments'])
const ONBOARDING_STEPS = STEPS.filter((s) => !HIDDEN_IN_ONBOARDING.includes(s.key));

// Where the student stopped, so coming back opens the same step (per browser; the answers themselves are saved in the profile).
const stepKey = (userId: string) => `cognipath-onboarding-step-${userId}`;


export default function OnboardingPage() {
  const { userId } = useUser();
  const { update } = useSession();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [blocks, setBlocks] = useState<BusyBlock[]>([]);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const consentsDefaulted = useRef(false);

  useEffect(() => {
    if (!userId) return;
    api.getStudentProfile(userId).then(
      (p) => {
        setProfile(p);
        // Coming back after stopping in the middle: open the step where the student left off.
        try {
          const saved = Number(localStorage.getItem(stepKey(userId)));
          if (!p.onboarded && Number.isInteger(saved) && saved > 0) setStep(Math.min(saved, ONBOARDING_STEPS.length - 1));
        } catch { /* storage not available: start at step 1 */ }
      },
      (e: Error) => setError(e.message),
    );
    loadBlocks(userId).then(setBlocks);
  }, [userId]);

  const currentKey = ONBOARDING_STEPS[step]?.key;
  useEffect(() => {
    // The privacy choices start ticked, but only when the student actually reaches that step, so a skipped step never gives consent.
    if (currentKey !== 'privacy' || consentsDefaulted.current || !profile || profile.onboarded) return;
    consentsDefaulted.current = true;
    setProfile({ ...profile, consents: { personalised_suggestions: true, email_events: true, calendar_import: true } });
  }, [currentKey, profile]);

  if (!profile) {
    return <div className="mx-auto max-w-2xl px-4 py-16">{error ? <ErrorNote>{error}</ErrorNote> : <p className="text-sm text-slate-600">Loading…</p>}</div>;
  }

  const current = ONBOARDING_STEPS[step];
  const last = step === ONBOARDING_STEPS.length - 1;

  async function next() {
    const problem = validateStep(current.key, profile!);
    if (problem) return setError(problem);
    setError(null);
    if (!last) {
      // Save what was typed so far (not finished yet), so nothing is lost if the student leaves now.
      api.putStudentProfile({ ...profile!, onboarded: false }).catch(() => {});
      try { localStorage.setItem(stepKey(userId), String(step + 1)); } catch { /* ignore */ }
      return setStep(step + 1);
    }
    await finish(false);
  }

  /** Saves everything and opens the dashboard. "skipping" leaves the rest of the steps as they are. */
  async function finish(skipping: boolean) {
    if (skipping) {
      const problem = validateStep('about', profile!);
      if (problem) return setError(problem);
    }
    setError(null);
    setBusy(true);
    try {
      await saveStudent({ ...profile!, onboarded: true }, blocks);
      try { localStorage.removeItem(stepKey(userId)); } catch { /* ignore */ }
      await update({}); // {} makes Auth.js run the jwt callback with trigger "update" (a bare update() only re-reads the cookie)
      window.location.assign('/cognipath');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your profile.');
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <Brand />
      <ol className="mt-8 flex items-center gap-2" aria-label="Progress">
        {ONBOARDING_STEPS.map((s, i) => (
          <li key={s.key} className="flex flex-1 items-center gap-2" aria-current={i === step ? 'step' : undefined}>
            <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold', i < step ? 'bg-slate-900 text-white' : i === step ? 'bg-slate-900 text-white ring-4 ring-slate-900/15' : 'bg-slate-200 text-slate-500')}>
              {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            {i < ONBOARDING_STEPS.length - 1 && <span className={cn('h-0.5 flex-1 rounded-full', i < step ? 'bg-slate-900' : 'bg-slate-200')} />}
          </li>
        ))}
      </ol>

      <div className="mt-6 rounded-2xl bg-white p-7 ring-1 ring-slate-900/5">
        <p className="text-xs font-medium text-slate-500">Step {step + 1} of {ONBOARDING_STEPS.length}</p>
        <h1 className="font-display text-2xl font-semibold tracking-tight">{current.title}</h1>
        <p className="mt-1 text-sm text-slate-600">{current.blurb}</p>
        <p className="mt-1 text-xs text-slate-500">Fields marked <span className="req-mark" style={{ marginLeft: 0 }}>*</span> are required. The others are optional.</p>
        <div className="mt-6">
          {current.key === 'commitments' ? (
            <CommitmentsSection blocks={blocks} onChange={setBlocks} from={mondayOf(nowISO().slice(0, 10))} />
          ) : (
            (() => {
              const Section = SECTIONS[current.key];
              return <Section profile={profile} onChange={setProfile} />;
            })()
          )}
        </div>
        {error && <div className="mt-5"><ErrorNote>{error}</ErrorNote></div>}
        <div className="mt-7 flex items-center justify-between">
          <button type="button" onClick={() => { setError(null); setStep(step - 1); }} disabled={step === 0 || busy} className="inline-flex items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:invisible"><ChevronLeft className="h-4 w-4" />Back</button>
          {step > 0 && !last && (
            <button type="button" onClick={() => finish(true)} disabled={busy} className="rounded-full px-3 py-2 text-sm font-medium text-slate-500 underline-offset-2 hover:bg-slate-100 hover:underline">Skip for now</button>
          )}
          <button type="button" onClick={next} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{last ? 'Finish' : 'Next'}{!last && <ChevronRight className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
