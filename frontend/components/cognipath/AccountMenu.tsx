'use client';

import Link from 'next/link';
import { LogOut, Settings } from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';

/** Settings link and sign-out for the dashboard header. */
export default function AccountMenu() {
  const { data: session } = useSession();
  const name = session?.user?.name || session?.user?.email;
  return (
    <div className="flex items-center gap-1 text-base">
      {name && <span className="mr-1 hidden max-w-56 truncate text-slate-600 sm:inline">{name}</span>}
      <Link href="/settings" style={{ color: '#334155' }} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 font-medium text-slate-700 hover:bg-slate-100"><Settings className="h-5 w-5" />Settings</Link>
      <button type="button" onClick={() => signOut({ callbackUrl: '/login' })} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 font-medium text-slate-700 hover:bg-slate-100"><LogOut className="h-5 w-5" />Sign out</button>
    </div>
  );
}
