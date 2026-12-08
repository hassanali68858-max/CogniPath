'use client';

import { useState } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';

import { AuthShell, ErrorNote } from '@/components/account/AuthShell';
import { Field, inputClass } from '@/components/account/fields';

export default function SignUpPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError('Use at least 8 characters for your password.');
    if (password !== again) return setError('The two passwords are not the same.');
    setBusy(true);
    try {
      const res = await fetch('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, password }) });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(typeof body?.detail === 'string' ? body.detail : 'Could not create the account.');
      }
      const login = await signIn('credentials', { email, password, redirect: false });
      if (login?.error) throw new Error('Your account was created, but logging in failed. Try logging in.');
      window.location.assign('/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Create your account" subtitle="One account for study, career and social planning." footer={<>Already have an account? <Link href="/login">Log in</Link></>}>
      <form className="acct-form" onSubmit={submit}>
        <Field label="Name" htmlFor="name"><input id="name" autoComplete="name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Email" htmlFor="email"><input id="email" type="email" autoComplete="email" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters."><input id="password" type="password" autoComplete="new-password" required className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label="Repeat password" htmlFor="again"><input id="again" type="password" autoComplete="new-password" required className={inputClass} value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button type="submit" disabled={busy} className="acct-btn acct-btn-primary">{busy ? 'Creating…' : 'Create account'}</button>
      </form>
    </AuthShell>
  );
}
