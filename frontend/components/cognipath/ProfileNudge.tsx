'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';

import type { StudentProfile } from '@/lib/types';

const KEY = 'cognipath-profile-nudge-dismissed';

/** What the agents still miss, in plain words. Empty when the profile is complete enough. */
export function missingParts(p: StudentProfile): string[] {
  const out: string[] = [];
  if (!p.studies.degree_level) out.push('your studies');
  if (p.career.countries.length === 0 && p.career.target_roles.length === 0) out.push('your career goals');
  return out;
}

/** A small reminder to finish the profile after "Skip for now" in onboarding. The student can dismiss it. */
export default function ProfileNudge({ profile }: { profile: StudentProfile }) {
  const [hidden, setHidden] = useState(true); // hidden until we know it was not dismissed (no flash)
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(KEY) === '1');
    } catch {
      setHidden(false);
    }
  }, []);

  const missing = missingParts(profile);
  if (hidden || missing.length === 0) return null;

  return (
    <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="status">
      <p className="min-w-0 flex-1">
        Finish your profile so the agents can suggest better things. Still missing: {missing.join(' and ')}.{' '}
        <Link href="/settings" className="font-semibold underline">Finish in Settings</Link>
      </p>
      <button
        type="button"
        aria-label="Hide this reminder"
        className="shrink-0 rounded-full p-1 hover:bg-amber-100"
        onClick={() => {
          try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ }
          setHidden(true);
        }}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
