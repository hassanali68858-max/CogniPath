// Rules for the gateway (app/api/[...path]/route.ts): who may call what.
// Pure functions, so they can be tested without a server.

export type Verdict = { ok: true } | { ok: false; status: number; detail: string };

const deny = (status: number, detail: string): Verdict => ({ ok: false, status, detail });

/** URL shapes that contain a student id, and where it sits. */
const OWNED_PATHS = [
  /^profiles\/([^/]+)/,
  /^shared\/profiles\/([^/]+)/,
  /^proposals\/([^/]+)\//,
  /^planner\/users\/([^/]+)/,
  /^tutor\/([^/]+)\//,
  /^demo\/reset\/([^/]+)/,
];

function idsInBody(body: unknown): string[] {
  const ids: string[] = [];
  const read = (x: unknown) => {
    if (!x || typeof x !== 'object') return;
    const o = x as { user_id?: unknown; profile?: unknown };
    if (typeof o.user_id === 'string') ids.push(o.user_id);
    if (o.profile && typeof o.profile === 'object') read(o.profile);
  };
  if (Array.isArray(body)) body.forEach(read);
  else read(body);
  return ids;
}

/**
 * path   the backend path without the /api prefix, e.g. "planner/users/u_1/current"
 * userId the logged-in student, or null
 */
export function checkAccess(
  path: string,
  query: URLSearchParams,
  body: unknown,
  userId: string | null,
  demoUser = 'student001',
): Verdict {
  if (path === 'health') return { ok: true };
  if (!userId) return deny(401, 'Please log in.');

  // Account and login routes are for the server only: the browser never talks to them.
  if (path === 'accounts' || path.startsWith('accounts/')) return deny(404, 'Not found.');

  // Demo tools reset and fill student001. Nobody else may trigger that.
  if (path.startsWith('demo/') && path !== 'demo/info' && userId !== demoUser) {
    return deny(403, 'Demo tools are only for the demo student.');
  }

  for (const pattern of OWNED_PATHS) {
    const owner = pattern.exec(path)?.[1];
    if (owner && owner !== 'catalog' && owner !== userId) return deny(403, 'That belongs to another student.');
  }
  const queryUser = query.get('user_id');
  if (queryUser && queryUser !== userId) return deny(403, 'That belongs to another student.');
  if (idsInBody(body).some((id) => id !== userId)) return deny(403, 'That belongs to another student.');

  return { ok: true };
}
