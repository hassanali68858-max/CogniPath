// Auth.js (next-auth v5): one login for the whole app.
// Passwords are checked by the backend (backend/accounts.py); this file never sees a password hash.
// The session is a signed cookie (JWT) that carries the student's id, which every agent then uses.

import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';

const BACKEND = process.env.BACKEND_URL ?? 'http://127.0.0.1:8000';
export const DEMO_USER = 'student001';
const DEMO_LOGIN = process.env.NEXT_PUBLIC_DEMO_LOGIN === 'true';

export const serviceHeaders = (): Record<string, string> => ({
  'Content-Type': 'application/json',
  'X-Service-Token': process.env.SERVICE_TOKEN ?? '',
});

/** Shown by the login page when the backend cannot be reached (instead of "wrong password"). */
class BackendDown extends CredentialsSignin {
  code = 'backend_down';
}

async function isOnboarded(userId: string): Promise<boolean> {
  try {
    const res = await fetch(`${BACKEND}/shared/profiles/${encodeURIComponent(userId)}`, {
      headers: serviceHeaders(),
      cache: 'no-store',
    });
    return res.ok ? !!(await res.json()).onboarded : false;
  } catch {
    return false;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: 'jwt', maxAge: 60 * 60 * 24 * 7 },
  pages: { signIn: '/login' },
  providers: [
    Credentials({
      id: 'credentials',
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        const email = String(credentials?.email ?? '').trim();
        const password = String(credentials?.password ?? '');
        if (!email || !password) return null;
        let res: Response;
        try {
          res = await fetch(`${BACKEND}/accounts/login`, {
            method: 'POST',
            headers: serviceHeaders(),
            body: JSON.stringify({ email, password }),
            cache: 'no-store',
          });
        } catch {
          throw new BackendDown();
        }
        if (res.status === 401 || res.status === 422) return null;
        if (!res.ok) throw new BackendDown();
        const user = await res.json();
        return { id: user.user_id, email: user.email, name: user.name || null, onboarded: !!user.onboarded };
      },
    }),
    // Team demos: one click as student001, no password. Only exists when NEXT_PUBLIC_DEMO_LOGIN=true.
    ...(DEMO_LOGIN
      ? [
          Credentials({
            id: 'demo',
            name: 'Demo student',
            credentials: {},
            async authorize() {
              return { id: DEMO_USER, name: 'Demo student', onboarded: true };
            },
          }),
        ]
      : []),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.onboarded = user.onboarded ?? false;
      }
      // Until the student is onboarded, ask the backend on every session read. The flag can then
      // never get stuck on "false", whatever the onboarding page does with update().
      if (token.uid && !token.onboarded) token.onboarded = await isOnboarded(token.uid);
      return token;
    },
    session({ session, token }) {
      session.user.id = token.uid ?? '';
      session.user.onboarded = !!token.onboarded;
      return session;
    },
  },
});
