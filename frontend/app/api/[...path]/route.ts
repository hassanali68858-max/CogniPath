// The gateway. The browser only ever talks to /api/...; this file:
//   1. checks the student is logged in,
//   2. checks the request is about that student's own data (lib/gateway.ts),
//   3. adds the shared service token and X-User-Id, and forwards it to the backend.
// The backend and the agents are never exposed to the browser.

import http from 'node:http';
import https from 'node:https';

import { NextRequest, NextResponse } from 'next/server';

import { auth, serviceHeaders } from '@/auth';
import { checkAccess, upstreamFor } from '@/lib/gateway';

const URLS = {
  backend: process.env.BACKEND_URL ?? 'http://127.0.0.1:8000',
  career: process.env.CAREER_URL ?? 'http://127.0.0.1:8001',
  event: process.env.EVENT_URL ?? 'http://127.0.0.1:8002',
};
const PASS_BACK = ['content-type', 'content-disposition'];

/**
 * Node's built-in fetch stops waiting for an answer after 5 minutes (UND_ERR_HEADERS_TIMEOUT). Reading a poster in
 * "thorough" mode takes about 10 minutes, so that one path is sent with node:http, which waits as long as the
 * agent needs. Everything else keeps using fetch.
 */
const SLOW_PATH = /^event\/poster-analysis\//;
function slowFetch(url: string, init: { method: string; headers: Headers; body?: ArrayBuffer }): Promise<Response> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const send = target.protocol === 'https:' ? https.request : http.request;
    const headers = Object.fromEntries(init.headers.entries());
    if (init.body) headers['content-length'] = String(init.body.byteLength);
    const req = send(target, { method: init.method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('error', reject);
      res.on('end', () => {
        const out = new Headers();
        for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) out.set(k, Array.isArray(v) ? v.join(', ') : v);
        const status = res.statusCode ?? 502;
        const empty = [204, 205, 304].includes(status);
        resolve(new Response(empty ? null : Buffer.concat(chunks), { status, headers: out }));
      });
    });
    req.on('error', reject); // no timeout is set on purpose
    if (init.body) req.write(Buffer.from(init.body));
    req.end();
  });
}

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const rest = path.join('/');
  const userId = (await auth())?.user?.id || null;

  // Read the body as bytes so file uploads (CV, poster photo) pass through unchanged.
  let rawBody: ArrayBuffer | undefined;
  let body: unknown;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    rawBody = await req.arrayBuffer();
    if (rawBody.byteLength && (req.headers.get('content-type') ?? '').includes('json')) {
      try {
        body = JSON.parse(new TextDecoder().decode(rawBody));
      } catch {
        return NextResponse.json({ detail: 'The request body is not valid JSON.' }, { status: 400 });
      }
    }
  }

  const verdict = checkAccess(rest, req.nextUrl.searchParams, body, userId);
  if (!verdict.ok) return NextResponse.json({ detail: verdict.detail }, { status: verdict.status });

  const target = upstreamFor(rest, URLS);
  const headers = new Headers(serviceHeaders());
  if (userId) headers.set('X-User-Id', userId);
  const type = req.headers.get('content-type');
  if (type) headers.set('Content-Type', type);
  else headers.delete('Content-Type');

  let upstream: Response;
  try {
    const url = `${target.base}/${target.path}${req.nextUrl.search}`;
    const payload = rawBody && rawBody.byteLength ? rawBody : undefined;
    upstream = SLOW_PATH.test(rest)
      ? await slowFetch(url, { method: req.method, headers, body: payload })
      : await fetch(url, { method: req.method, headers, body: payload, cache: 'no-store' });
  } catch {
    const name = target.service === 'backend' ? 'the backend' : `the ${target.service} agent`;
    return NextResponse.json({ detail: `Cannot reach ${name}. Is it running?` }, { status: 502 });
  }

  const out = new Headers();
  PASS_BACK.forEach((h) => upstream.headers.get(h) && out.set(h, upstream.headers.get(h)!));
  const empty = [204, 205, 304].includes(upstream.status);
  return new NextResponse(empty ? null : upstream.body, { status: upstream.status, headers: out });
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
