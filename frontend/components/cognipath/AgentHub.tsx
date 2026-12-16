'use client';

import Link from 'next/link';
import { ArrowRight, Briefcase, GraduationCap, Ticket } from 'lucide-react';

const AGENTS = [
  { href: '/tutor', name: 'Tutor Agent', text: 'Study progress, courses, practice quizzes', icon: GraduationCap, tint: 'bg-blue-100 text-blue-700', ring: 'hover:ring-blue-300' },
  { href: '/career', name: 'Career Agent', text: 'CV, job matches, applications', icon: Briefcase, tint: 'bg-orange-100 text-orange-700', ring: 'hover:ring-orange-300' },
  { href: '/events', name: 'Event Agent', text: 'Events picked for you, posters', icon: Ticket, tint: 'bg-green-100 text-green-700', ring: 'hover:ring-green-300' },
] as const;

/** Three big buttons to the agents' own pages (study blue, career orange, social green). */
export default function AgentHub() {
  return (
    <nav aria-label="Your agents" className="grid gap-3 sm:grid-cols-3">
      {AGENTS.map(({ href, name, text, icon: Icon, tint, ring }) => (
        <Link key={href} href={href} style={{ color: 'var(--ink)' }} className={`group flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-900/5 transition hover:shadow-sm ${ring}`}>
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tint}`}><Icon className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="[display:block] text-sm font-semibold">{name}</span>
<span className="[display:block] truncate text-xs text-slate-500">{text}</span>
          </span>
          <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5" />
        </Link>
      ))}
    </nav>
  );
}
