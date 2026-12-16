'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Briefcase } from 'lucide-react';

import type { InternshipMatch } from '@/lib/cognipath/types';
import { useUser } from '@/components/UserProvider';
import CareerSkillGapCard from './CareerSkillGapCard';

// The Career Agent is reached through the gateway (/api/career/...), never directly.
const CAREER_URL = '/api/career';

const card = 'rounded-2xl bg-white p-6 ring-1 ring-slate-900/5';

/** Real job matches from the Career Agent. No demo data: if there is nothing, it says why. */
export default function CareerMatchesLive() {
  const { userId } = useUser();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [matches, setMatches] = useState<InternshipMatch[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${CAREER_URL}/matches/${encodeURIComponent(userId)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Career API answered ${res.status}`);
        return res.json() as Promise<InternshipMatch[]>;
      })
      .then((data) => { if (!cancelled) { setMatches(data); setState('ready'); } })
      .catch(() => { if (!cancelled) setState('error'); });
    return () => { cancelled = true; };
  }, [userId]);

  if (state === 'ready' && matches.length > 0) return <CareerSkillGapCard matches={matches} />;

  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-100 text-orange-700"><Briefcase className="h-4 w-4" /></span>Job matches</h3>
        <Link href="/career" className="inline-flex items-center gap-1 text-sm font-medium text-orange-700 hover:underline">Open<ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
      <p className="mt-4 text-sm text-slate-600">
        {state === 'loading' && 'Loading your matches…'}
        {state === 'error' && 'The Career Agent is not reachable right now. Try again in a moment.'}
        {state === 'ready' && (
          <>No matches yet. Upload your CV and set your job preferences, then run the agent. <Link href="/career" className="font-medium text-orange-700 hover:underline">Go to Career</Link></>
        )}
      </p>
    </div>
  );
}
