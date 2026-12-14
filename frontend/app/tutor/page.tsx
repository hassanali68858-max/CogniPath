import '../cognipath/dashboard.css';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import TutorProgressCard from '@/components/cognipath/TutorProgressCard';

export const metadata = { title: 'Tutor · CogniPath' };

/** Tutor Agent page: the study-progress card with the full width of the screen. */
export default function TutorPage() {
  return (
    <div className="cognipath-dashboard min-h-screen bg-[#F6F7F9] text-slate-900">
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
        <Link href="/cognipath" style={{ color: '#334155' }} className="inline-flex items-center gap-1.5 text-sm font-medium hover:underline">
          <ArrowLeft className="h-4 w-4" />My dashboard
        </Link>
        <header>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Tutor Agent</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Your studies</h1>
          <p className="mt-1 text-sm text-slate-600">Credits and pace, next courses, and practice quizzes. Send study sessions to your planner.</p>
        </header>
        <TutorProgressCard />
      </main>
    </div>
  );
}
