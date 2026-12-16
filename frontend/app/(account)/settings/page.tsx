'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';

import { ErrorNote } from '@/components/account/AuthShell';
import CommitmentsSection from '@/components/account/CommitmentsSection';
import { SECTIONS, STEPS, validateStep } from '@/components/account/fields';
import { useToast } from '@/components/Toast';
import { useUser } from '@/components/UserProvider';
import { api } from '@/lib/api';
import { loadBlocks, saveStudent } from '@/lib/cognipath/account-save';
import { mondayOf } from '@/lib/cognipath/commitments';
import { nowISO } from '@/lib/cognipath/theme';
import type { BusyBlock, StudentProfile } from '@/lib/types';

export default function SettingsPage() {
  const { userId } = useUser();
  const { data: session } = useSession();
  const toast = useToast();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [blocks, setBlocks] = useState<BusyBlock[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    api.getStudentProfile(userId).then(setProfile, (e: Error) => setError(e.message));
    loadBlocks(userId).then(setBlocks);
  }, [userId]);

  async function save() {
    if (!profile) return;
    const problem = validateStep('all', profile);
    if (problem) return setError(problem);
    setError(null);
    setBusy(true);
    try {
      setProfile(await saveStudent({ ...profile, onboarded: true }, blocks));
      toast('success', 'Settings saved', 'Re-plan to apply the changes to your week.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <Link href="/cognipath" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />Back to your week</Link>
      <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight">Settings</h1>
      <p className="mt-1 text-sm text-slate-600">Signed in as <b>{session?.user?.email || session?.user?.name || userId}</b></p>
      <p className="mt-1 text-xs text-slate-500">Fields marked <span className="req-mark" style={{ marginLeft: 0 }}>*</span> are required. The others are optional.</p>

      {!profile ? (
        <div className="mt-8">{error ? <ErrorNote>{error}</ErrorNote> : <p className="text-sm text-slate-600">Loading…</p>}</div>
      ) : (
        <>
          {STEPS.map((s) => (
            <section key={s.key} className="mt-6 rounded-2xl bg-white p-7 ring-1 ring-slate-900/5" aria-labelledby={`h-${s.key}`}>
              <h2 id={`h-${s.key}`} className="font-display text-xl font-semibold tracking-tight">{s.title}</h2>
              <p className="mb-5 mt-1 text-sm text-slate-600">{s.blurb}</p>
              {s.key === 'commitments' ? (
                <CommitmentsSection blocks={blocks} onChange={setBlocks} from={mondayOf(nowISO().slice(0, 10))} />
              ) : (
                (() => {
                  const Section = SECTIONS[s.key];
                  return <Section profile={profile} onChange={setProfile} />;
                })()
              )}
            </section>
          ))}
          {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
          <div className="sticky bottom-0 mt-6 flex items-center justify-between gap-3 rounded-2xl bg-white/90 p-4 ring-1 ring-slate-900/5 backdrop-blur">
            <button type="button" onClick={() => signOut({ callbackUrl: '/login' })} className="rounded-full px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100">Sign out</button>
            <button type="button" onClick={save} disabled={busy} className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save changes</button>
          </div>
        </>
      )}
    </div>
  );
}
