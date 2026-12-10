// The gateway. The browser only ever talks to /api/...; this file:
//   1. checks the student is logged in,
//   2. checks the request is about that student's own data (lib/gateway.ts),
//   3. adds the shared service token and X-User-Id, and forwards it to the backend.
// The backend and the agents are never exposed to the browser.

import { NextRequest, NextResponse } from 'next/server';

import { auth, serviceHeaders } from '@/auth';
import { checkAccess } from '@/lib/gateway';

const BACKEND = process.env.BACKEND_URL ?? 'http://127.0.0.1:8000';
const PASS_BACK = ['content-type', 'content-disposition'];

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const rest = path.join('/');
  const userId = (await auth())?.user?.id || null;

  let bodyText: string | undefined;
  let body: unknown;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    bodyText = await req.text();
    if (bodyText && (req.headers.get('content-type') ?? '').includes('json')) {
      try {
        body = JSON.parse(bodyText);
      } catch {
        return NextResponse.json({ detail: 'The request body is not valid JSON.' }, { status: 400 });
      }
    }
  }

  const verdict = checkAccess(rest, req.nextUrl.searchParams, body, userId);
  if (!verdict.ok) return NextResponse.json({ detail: verdict.detail }, { status: verdict.status });

  const headers = new Headers(serviceHeaders());
  if (userId) headers.set('X-User-Id', userId);
  const type = req.headers.get('content-type');
  if (type) headers.set('Content-Type', type);
  else headers.delete('Content-Type');

  let upstream: Response;
  try {
    upstream = await fetch(`${BACKEND}/${rest}${req.nextUrl.search}`, {
      method: req.method,
      headers,
      body: bodyText || undefined,
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json({ detail: 'Cannot reach the backend. Is it running?' }, { status: 502 });
  }

  const out = new Headers();
  PASS_BACK.forEach((h) => upstream.headers.get(h) && out.set(h, upstream.headers.get(h)!));
  const empty = [204, 205, 304].includes(upstream.status);
  return new NextResponse(empty ? null : upstream.body, { status: upstream.status, headers: out });
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
