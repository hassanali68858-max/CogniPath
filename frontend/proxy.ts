// Runs before every page (Next.js 16 "proxy", formerly "middleware").
// Not logged in -> /login. Logged in but not onboarded -> /onboarding. API routes check themselves.

import { NextResponse } from 'next/server';

import { auth } from '@/auth';

const PUBLIC_PAGES = ['/login', '/signup'];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const user = req.auth?.user;
  const isPublic = PUBLIC_PAGES.includes(pathname);

  if (!user) {
    if (pathname === '/') return NextResponse.redirect(new URL('/cognipath', req.nextUrl)); // the dashboard is the home page
  if (isPublic) return NextResponse.next();
    const login = new URL('/login', req.nextUrl);
    if (pathname !== '/') login.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(login);
  }
  if (isPublic) return NextResponse.redirect(new URL(user.onboarded ? '/cognipath' : '/onboarding', req.nextUrl));
  if (!user.onboarded && pathname !== '/onboarding') return NextResponse.redirect(new URL('/onboarding', req.nextUrl));
  return NextResponse.next();
});

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};
