'use client';

import Link from 'next/link';
import { LogOut, Settings } from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';

/** Settings link and sign-out for the dashboard header. */
export default function AccountMenu() {
  const { data: session } = useSession();
  const name = session?.user?.name || session?.user?.email;
  return (
    <div className="flex items-center gap-1 text-sm">
      {name && <span className="mr-1 hidden max-w-40 truncate text-slate-600 sm:inline">{name}</span>}
      <Link href="/tutor" style={{ color: '#334155' }} className="hidden items-center rounded-full px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 sm:inline-flex">Tutor</Link>
      <Link href="/career" style={{ color: '#334155' }} className="hidden items-center rounded-full px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 sm:inline-flex">Career</Link>
      <Link href="/events" style={{ color: '#334155' }} className="hidden items-center rounded-full px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 sm:inline-flex">Events</Link>
      <Link href="/settings" style={{ color: '#334155' }} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"><Settings className="h-4 w-4" />Settings</Link>
      <button type="button" onClick={() => signOut({ callbackUrl: '/login' })} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"><LogOut className="h-4 w-4" />Sign out</button>
    </div>
  );
}
