// Sign-up. The browser posts here; the server creates the account in the backend with the service token.
// (A static route beats the catch-all gateway, so /api/signup never reaches the gateway.)

import { NextRequest, NextResponse } from 'next/server';

import { serviceHeaders } from '@/auth';
import { sendWelcomeEmail } from '@/lib/email';

const BACKEND = process.env.BACKEND_URL ?? 'http://127.0.0.1:8000';

export async function POST(req: NextRequest) {
  const input = await req.json().catch(() => null);
  const email = String(input?.email ?? '').trim();
  const password = String(input?.password ?? '');
  const name = String(input?.name ?? '').trim();
  if (!email || password.length < 8) {
    return NextResponse.json({ detail: 'Enter your email and a password of at least 8 characters.' }, { status: 422 });
  }

  let res: Response;
  try {
    res = await fetch(`${BACKEND}/accounts`, {
      method: 'POST',
      headers: serviceHeaders(),
      body: JSON.stringify({ email, password, name }),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json({ detail: 'Cannot reach the backend. Is it running?' }, { status: 502 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail : 'Could not create the account.';
    return NextResponse.json({ detail }, { status: res.status });
  }
  // Welcome email: not awaited, so sign-up never waits for the email service (and never fails because of it).
  const appUrl = (process.env.APP_URL ?? req.nextUrl.origin).replace(/\/$/, '') + '/cognipath';
  void sendWelcomeEmail(email, name, appUrl);
  return NextResponse.json({ ok: true }, { status: 201 });
}
