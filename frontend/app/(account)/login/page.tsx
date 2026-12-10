'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';

import { AuthShell, ErrorNote } from '@/components/account/AuthShell';
import { Field, inputClass } from '@/components/account/fields';

const DEMO_LOGIN = process.env.NEXT_PUBLIC_DEMO_LOGIN === 'true';

/** Only follow links that stay on this site. */
const safe = (url: string | null) => (url && url.startsWith('/') && !url.startsWith('//') ? url : '/cognipath');

function LoginForm() {
  const target = safe(useSearchParams().get('callbackUrl'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function login(provider: 'credentials' | 'demo', data: Record<string, string> = {}) {
    setBusy(true);
    setError(null);
    const res = await signIn(provider, { ...data, redirect: false });
    if (res?.error) {
      setError(res.code === 'backend_down' ? 'Cannot reach the server. Is the backend running?' : 'Wrong email or password.');
      setBusy(false);
      return;
    }
    window.location.assign(target); // a full load, so the server sees the new login
  }

  return (
    <AuthShell title="Welcome back" subtitle="Log in to see your week." footer={<>New here? <Link href="/signup">Create an account</Link></>}>
      <form className="acct-form" onSubmit={(e) => { e.preventDefault(); login('credentials', { email, password }); }}>
        <Field label="Email" htmlFor="email"><input id="email" type="email" autoComplete="email" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password" htmlFor="password"><input id="password" type="password" autoComplete="current-password" required className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button type="submit" disabled={busy} className="acct-btn acct-btn-primary">{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      {DEMO_LOGIN && (
        <>
          <div className="acct-divider">or</div>
          <button type="button" disabled={busy} onClick={() => login('demo')} className="acct-btn acct-btn-secondary">Continue as the demo student</button>
        </>
      )}
    </AuthShell>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
