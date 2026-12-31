import { checkChange } from '../src/core/model/types.ts';
import { MAX_BATCH } from '../src/core/sync/sync.ts';
import { clearCookie, readSession, sessionCookie, vercelSignIn, type Env } from './auth.ts';
import type { Db } from './db.ts';

export interface AppConfig {
  clientId?: string;
  clientSecret?: string;
  /** Signs the session cookie. Changing it signs everyone out. */
  sessionSecret?: string;
  /** Comma-separated emails that may sign in. */
  allowedEmails?: string;
}
interface Options {
  db: Db | null;
  config: AppConfig;
  fetch?: typeof fetch;
  now?: () => number;
  log?: (message: string) => void;
}

/** Every write must carry this header, which other sites cannot send. */
export const REQUEST_HEADER = 'nickis-planner';
const MAX_BODY = 4_000_000;

const json = (body: unknown, status = 200, cookies: string[] = []) => {
  const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(JSON.stringify(body), { status, headers });
};
const redirect = (to: string, cookies: string[]) => {
  const headers = new Headers({ location: to, 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
};

function missingSettings(db: Db | null, c: AppConfig, allowed: Set<string>) {
  return [
    !db && 'DATABASE_URL',
    !c.clientId && 'VERCEL_APP_CLIENT_ID',
    !c.clientSecret && 'VERCEL_APP_CLIENT_SECRET',
    (c.sessionSecret?.length ?? 0) < 32 && 'SESSION_SECRET',
    !allowed.size && 'ALLOWED_EMAILS',
  ].filter((x) => x !== false);
}

export function createApp({ db, config, fetch: fetcher = fetch, now = Date.now, log = console.error }: Options) {
  const allowed = new Set((config.allowedEmails ?? '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean));
  const missing = missingSettings(db, config, allowed);
  const secret = new TextEncoder().encode(config.sessionSecret);
  const vercel = vercelSignIn(config.clientId ?? '', config.clientSecret ?? '', fetcher);

  async function route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const secure = (request.headers.get('x-forwarded-proto') ?? url.protocol).startsWith('https');
    const origin = `${secure ? 'https' : 'http'}://${url.host}`;
    const env: Env = { secret, secure, now: now() };
    const at = `${request.method} ${url.pathname}`;

    if (request.method !== 'GET') {
      const from = request.headers.get('origin');
      const site = request.headers.get('sec-fetch-site');
      if (request.headers.get('x-requested-with') !== REQUEST_HEADER || (site && site !== 'same-origin') || (from && new URL(from).host !== url.host)) {
        return json({ error: 'forbidden' }, 403);
      }
    }
    if (at === 'POST /api/auth/logout') return json({ ok: true }, 200, [clearCookie(secure)]);
    if (missing.length || !db) return json({ error: 'not_configured', missing }, 503);

    if (at === 'GET /api/auth/login') {
      const { location, cookie } = await vercel.begin(origin, env);
      return redirect(location, [cookie]);
    }
    if (at === 'GET /api/auth/callback') {
      try {
        const { verified, ...user } = await vercel.finish(request, origin, env);
        if (!verified || !allowed.has(user.email.toLowerCase())) return redirect('/?signin=denied', [vercel.clear(secure)]);
        return redirect('/', [vercel.clear(secure), await sessionCookie(user, env)]);
      } catch (e) {
        log(`sign-in failed: ${e instanceof Error ? e.message : 'unknown'}`);
        return redirect('/?signin=failed', [vercel.clear(secure)]);
      }
    }
    if (url.pathname !== '/api/sync') return json({ error: 'not_found' }, 404);

    const session = await readSession(request, env);
    // Checked on every request, so taking someone off the list locks them out at once.
    if (!session || !allowed.has(session.user.email.toLowerCase())) return json({ error: 'signed_out' }, 401);
    const { user } = session;

    if (request.method === 'GET') {
      const since = Number(url.searchParams.get('since') ?? 0);
      if (!Number.isSafeInteger(since) || since < 0) return json({ error: 'bad_request' }, 400);
      const [row] = await db.query('select planner_pull($1, $2) as page', [user.id, since]);
      return json({ user, ...(row.page as object) }, 200, session.stale ? [await sessionCookie(user, env)] : []);
    }
    if (request.method === 'POST') {
      const text = await request.text();
      if (text.length > MAX_BODY) return json({ error: 'too_large' }, 413);
      const { changes, problem } = readChanges(text);
      if (!changes) return json({ error: 'bad_request', problem }, 400);
      const [row] = await db.query('select planner_push($1, $2::jsonb) as results', [user.id, JSON.stringify(changes)]);
      return json({ results: row.results });
    }
    return json({ error: 'not_allowed' }, 405);
  }

  return async (request: Request): Promise<Response> => {
    try {
      return await route(request);
    } catch (e) {
      log(`request failed: ${e instanceof Error ? e.name : 'unknown'}`);
      return json({ error: 'server_error' }, 500);
    }
  };
}

function readChanges(text: string): { changes?: unknown[]; problem?: string } {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { problem: 'body is not JSON' };
  }
  const list = (body as { changes?: unknown } | null)?.changes;
  if (!Array.isArray(list) || list.length > MAX_BATCH) return { problem: `changes must be a list of at most ${MAX_BATCH}` };
  const changes = [];
  for (const c of list) {
    const problem = checkChange(c) ?? (Number.isSafeInteger(c.base) && c.base >= 0 ? null : 'base must be a revision number');
    if (problem) return { problem };
    changes.push({ kind: c.kind, id: c.id, data: c.data, base: c.base });
  }
  return { changes };
}
