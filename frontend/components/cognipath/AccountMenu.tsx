'use client';

import Link from 'next/link';
import { LogOut, Settings } from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';

import { ThemeToggle } from '@/components/ThemeToggle';

/** Settings link and sign-out for the dashboard header. */
export default function AccountMenu() {
  const { data: session } = useSession();
  const name = session?.user?.name || session?.user?.email;
  return (
    <div className="flex items-center gap-1 text-base">
      {name && <span className="mr-1 hidden max-w-56 truncate font-bold text-slate-600 sm:inline">{name}</span>}
      <ThemeToggle />
      <Link href="/settings" style={{ color: 'var(--ink-2)' }} className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 font-medium text-slate-700 hover:bg-slate-100 sm:px-4 sm:py-2.5" aria-label="Settings"><Settings className="h-5 w-5" /><span className="hidden sm:inline">Settings</span></Link>
      <button type="button" onClick={() => signOut({ callbackUrl: '/login' })} className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 font-medium text-slate-700 hover:bg-slate-100 sm:px-4 sm:py-2.5" aria-label="Sign out"><LogOut className="h-5 w-5" /><span className="hidden sm:inline">Sign out</span></button>
    </div>
  );
}
