import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from './app.ts';
import { sessionCookie } from './auth.ts';

/**
 * The app for this computer only: a real Postgres running in-process and a sign-in button that
 * skips Vercel. Nothing under api/ imports this file, so it cannot be deployed (see boundaries.test.ts).
 */
export async function createLocalApp(dataDir: string | undefined) {
  const pg = new PGlite(dataDir);
  await pg.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const sessionSecret = 'local-only-secret-never-deployed-0000';
  const app = createApp({
    db: { query: async (text, params) => (await pg.query(text, params)).rows as Record<string, unknown>[] },
    config: { clientId: 'local', clientSecret: 'local', sessionSecret, allowedEmails: 'demo@localhost' },
  });
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname !== '/api/auth/login') return app(request);
    // `?as=name` gives each browser test its own empty planner.
    const id = `local-${url.searchParams.get('as') ?? 'demo'}`;
    const env = { secret: new TextEncoder().encode(sessionSecret), secure: false, now: Date.now() };
    return new Response(null, { status: 302, headers: { location: '/', 'set-cookie': await sessionCookie({ id, email: 'demo@localhost', name: 'Local demo' }, env) } });
  };
}
