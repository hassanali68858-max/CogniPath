'use client';

import { useEffect, useState } from 'react';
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

export default function OnboardingPage() {
  const { userId } = useUser();
  const { update } = useSession();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [blocks, setBlocks] = useState<BusyBlock[]>([]);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    api.getStudentProfile(userId).then(setProfile, (e: Error) => setError(e.message));
    loadBlocks(userId).then(setBlocks);
  }, [userId]);

  if (!profile) {
    return <div className="mx-auto max-w-2xl px-4 py-16">{error ? <ErrorNote>{error}</ErrorNote> : <p className="text-sm text-slate-600">Loading…</p>}</div>;
  }

  const current = STEPS[step];
  const last = step === STEPS.length - 1;

  async function next() {
    const problem = validateStep(current.key, profile!);
    if (problem) return setError(problem);
    setError(null);
    if (!last) return setStep(step + 1);
    setBusy(true);
    try {
      await saveStudent({ ...profile!, onboarded: true }, blocks);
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
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex flex-1 items-center gap-2" aria-current={i === step ? 'step' : undefined}>
            <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold', i < step ? 'bg-slate-900 text-white' : i === step ? 'bg-slate-900 text-white ring-4 ring-slate-900/15' : 'bg-slate-200 text-slate-500')}>
              {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            {i < STEPS.length - 1 && <span className={cn('h-0.5 flex-1 rounded-full', i < step ? 'bg-slate-900' : 'bg-slate-200')} />}
          </li>
        ))}
      </ol>

      <div className="mt-6 rounded-2xl bg-white p-7 ring-1 ring-slate-900/5">
        <p className="text-xs font-medium text-slate-500">Step {step + 1} of {STEPS.length}</p>
        <h1 className="font-display text-2xl font-semibold tracking-tight">{current.title}</h1>
        <p className="mt-1 text-sm text-slate-600">{current.blurb}</p>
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
          <button type="button" onClick={next} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{last ? 'Finish' : 'Next'}{!last && <ChevronRight className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
