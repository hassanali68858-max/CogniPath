'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Briefcase, CalendarClock, Clock, EyeOff, GraduationCap, Loader2, ShieldCheck, User } from 'lucide-react';
import { useSession } from 'next-auth/react';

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
import './settings.css';

const ICONS: Record<string, React.ReactNode> = {
  about: <User size={18} />,
  studies: <GraduationCap size={18} />,
  career: <Briefcase size={18} />,
  time: <Clock size={18} />,
  commitments: <CalendarClock size={18} />,
  privacy: <ShieldCheck size={18} />,
};

export default function SettingsPage() {
  const { userId } = useUser();
  const { data: session } = useSession();
  const toast = useToast();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [blocks, setBlocks] = useState<BusyBlock[]>([]);
  const [blocksReady, setBlocksReady] = useState(false);
  const [saved, setSaved] = useState<string | null>(null); // what is stored now, to tell if there is anything to save
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(STEPS[0].key as string);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const wrapRef = useRef<HTMLDivElement>(null);
  const [showCommitments, setShowCommitments] = useState(false); // the "Lectures and work" card stays hidden until "Fix commitment" is pressed

  // The top bar is sticky and its height changes with the window width (its links wrap). The sticky section list
  // sits just under it, so the page reads the bar's height and hands it to the CSS as --topbar-h.
  useEffect(() => {
    const bar = document.querySelector('header');
    const wrap = wrapRef.current;
    if (!bar || !wrap) return;
    const set = () => wrap.style.setProperty('--topbar-h', `${Math.round(bar.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!userId) return;
    api.getStudentProfile(userId).then(setProfile, (e: Error) => setError(e.message));
    loadBlocks(userId).then((b) => { setBlocks(b); setBlocksReady(true); });
  }, [userId]);

  const snapshot = useMemo(() => (profile ? JSON.stringify({ profile, blocks }) : null), [profile, blocks]);
  useEffect(() => {
    if (saved === null && snapshot && blocksReady) setSaved(snapshot);
  }, [saved, snapshot, blocksReady]);
  const dirty = saved !== null && snapshot !== saved;

  // Highlight the section that is on screen
  useEffect(() => {
    if (!profile) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.getAttribute('data-key') ?? STEPS[0].key);
      },
      { rootMargin: '-15% 0px -70% 0px' },
    );
    Object.values(sectionRefs.current).forEach((el) => el && obs.observe(el));
    return () => obs.disconnect();
  }, [profile, showCommitments]);

  async function save() {
    if (!profile) return;
    const problem = validateStep('all', profile);
    if (problem) return setError(problem);
    setError(null);
    setBusy(true);
    try {
      const stored = await saveStudent({ ...profile, onboarded: true }, blocks);
      setProfile(stored);
      setSaved(JSON.stringify({ profile: stored, blocks }));
      toast('success', 'Settings saved', 'Re-plan to apply the changes to your week.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  // Shows the "Lectures and work" card and brings it into view.
  function revealCommitments() {
    setShowCommitments(true);
    setActive('commitments');
    requestAnimationFrame(() => requestAnimationFrame(() => sectionRefs.current.commitments?.scrollIntoView({ behavior: 'smooth', block: 'start' })));
  }

  // The opposite of "Fix commitment": tucks the card away again. The commitments and any unsaved changes are kept.
  function hideCommitments() {
    setShowCommitments(false);
    setActive('time');
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector('.set-fix')?.scrollIntoView({ behavior: 'smooth', block: 'center' })));
  }

  function jump(key: string) {
    if (key === 'commitments' && !showCommitments) return revealCommitments();
    setActive(key);
    sectionRefs.current[key]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="set-wrap" ref={wrapRef}>
      <h1 className="set-title font-display">Settings</h1>
      <p className="set-sub">Signed in as <b>{session?.user?.email || session?.user?.name || userId}</b></p>
      <p className="set-legend">Fields marked <span className="req-mark" style={{ marginLeft: 0 }}>*</span> are required. The others are optional.</p>

      {!profile ? (
        <div className="mt-8">{error ? <ErrorNote>{error}</ErrorNote> : <p className="text-sm" style={{ color: 'var(--text-2)' }}>Loading…</p>}</div>
      ) : (
        <div className="set-grid">
          <nav className="set-nav" aria-label="Settings sections">
            {STEPS.map((s) => (
              <button key={s.key} type="button" className={`set-link${active === s.key ? ' on' : ''}`} aria-current={active === s.key ? 'true' : undefined} onClick={() => jump(s.key)}>
                {ICONS[s.key]}{s.title}
              </button>
            ))}
          </nav>

          <div className="min-w-0">
            {STEPS.map((s) => s.key === 'commitments' && !showCommitments ? (
              <div key={s.key} className="set-fix">
                <button type="button" onClick={revealCommitments}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">
                  <CalendarClock size={16} />Fix commitment
                </button>
              </div>
            ) : (
              <section key={s.key} data-key={s.key} ref={(el) => { sectionRefs.current[s.key] = el; }} className="set-card" aria-labelledby={`h-${s.key}`}>
                <div className="set-card-head">
                  <span className="set-ico">{ICONS[s.key]}</span>
                  <div>
                    <h2 id={`h-${s.key}`}>{s.title}</h2>
                    <p>{s.blurb}</p>
                  </div>
                  {s.key === 'commitments' && (
                    <button type="button" className="set-hide" onClick={hideCommitments} aria-label="Hide the Lectures and work card">
                      <EyeOff size={14} />Hide
                    </button>
                  )}
                </div>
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

            {error && <div className="set-error"><ErrorNote>{error}</ErrorNote></div>}

            <div className="set-save">
              <span className="set-status" role="status">
                <span className={`set-dot${dirty ? ' dirty' : ''}`} />
                {dirty ? 'You have unsaved changes' : 'All changes saved'}
              </span>
              <button type="button" onClick={save} disabled={busy || !dirty} className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-50" style={{ background: 'var(--brand)', color: '#fff' }}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}Save changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
