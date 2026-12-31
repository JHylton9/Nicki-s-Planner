import { PGlite } from '@electric-sql/pglite';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { createApp, type AppConfig } from '../../server/app.ts';
import type { Db } from '../../server/db.ts';
import { put, del } from '../../src/core/model/types.ts';
import { task } from './builders.ts';

const ORIGIN = 'https://planner.example';
let pg: PGlite;
let db: Db;
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: object;
/** What the stand-in for Vercel answers with. */
let vercel: { email: string; verified: boolean; nonce: string; aud: string; tokenStatus: number };
let sentToVercel: URLSearchParams;
let now = Date.parse('2027-01-01T00:00:00Z');

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(readFileSync('db/schema.sql', 'utf8'));
  await pg.exec(readFileSync('db/schema.sql', 'utf8')); // safe to run again
  db = { query: async (text, params) => (await pg.query(text, params)).rows as Record<string, unknown>[] };
  keys = await generateKeyPair('RS256');
  jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'RS256' };
});
afterAll(() => pg.close());
beforeEach(async () => {
  await pg.exec('delete from planner_item; delete from planner_owner');
  vercel = { email: 'nicki@example.com', verified: true, nonce: '', aud: 'cl_1', tokenStatus: 200 };
  now = Date.parse('2027-01-01T00:00:00Z');
});

const config: AppConfig = { clientId: 'cl_1', clientSecret: 'shh', sessionSecret: 's'.repeat(32), allowedEmails: 'Nicki@Example.com, jay@example.com' };

const fakeVercel: typeof fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.endsWith('/.well-known/jwks')) return Response.json({ keys: [jwk] });
  if (url.endsWith('/login/oauth/token')) {
    sentToVercel = init!.body as URLSearchParams;
    if (vercel.tokenStatus !== 200) return new Response('no', { status: vercel.tokenStatus });
    const s = Math.floor(now / 1000);
    const id = await new SignJWT({ nonce: vercel.nonce, email: vercel.email }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer('https://vercel.com').setAudience(vercel.aud).setSubject(`sub-${vercel.email}`).setIssuedAt(s).setExpirationTime(s + 3600).sign(keys.privateKey);
    return Response.json({ access_token: 'vca_x', id_token: id });
  }
  if (url.endsWith('/login/oauth/userinfo')) return Response.json({ sub: `sub-${vercel.email}`, email: vercel.email, email_verified: vercel.verified, name: 'Nicki' });
  throw new Error(`unexpected ${url}`);
};
const app = (over: Partial<AppConfig> = {}) => createApp({ db, config: { ...config, ...over }, fetch: fakeVercel, now: () => now });

const cookiesOf = (r: Response) => r.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');
async function start(a = app()) {
  const r = await a(new Request(`${ORIGIN}/api/auth/login`));
  const to = new URL(r.headers.get('location')!);
  vercel.nonce = to.searchParams.get('nonce')!;
  return { r, to, cookie: cookiesOf(r), state: to.searchParams.get('state')! };
}
async function signIn(email = 'nicki@example.com', a = app()) {
  vercel.email = email;
  const { cookie, state } = await start(a);
  return a(new Request(`${ORIGIN}/api/auth/callback?code=abc&state=${state}`, { headers: { cookie } }));
}
const push = (cookie: string, changes: unknown, headers: Record<string, string> = {}, a = app()) =>
  a(new Request(`${ORIGIN}/api/sync`, { method: 'POST', headers: { cookie, 'content-type': 'application/json', 'x-requested-with': 'nickis-planner', ...headers }, body: typeof changes === 'string' ? changes : JSON.stringify({ changes }) }));
const pull = (cookie: string, since = 0, a = app()) => a(new Request(`${ORIGIN}/api/sync?since=${since}`, { headers: { cookie } }));
const edit = (title: string, base = 0, id = 't1') => ({ ...put('task', task({ id, title })), base });

describe('signing in', () => {
  test('sends the person to Vercel with a one-time challenge', async () => {
    const { r, to } = await start();
    expect(r.status).toBe(302);
    expect(to.origin + to.pathname).toBe('https://vercel.com/oauth/authorize');
    expect(Object.fromEntries(to.searchParams)).toMatchObject({ client_id: 'cl_1', response_type: 'code', scope: 'openid email profile', code_challenge_method: 'S256', redirect_uri: `${ORIGIN}/api/auth/callback` });
  });
  test('lets an allowed person in with a cookie scripts cannot read', async () => {
    const r = await signIn();
    expect(r.headers.get('location')).toBe('/');
    const session = r.headers.getSetCookie().find((c) => c.startsWith('__Host-planner='))!;
    expect(session).toMatch(/HttpOnly/);
    expect(session).toMatch(/Secure/);
    expect(session).toMatch(/SameSite=Lax/);
    expect(sentToVercel.get('code_verifier')).toHaveLength(43);
    expect(await (await pull(cookiesOf(r))).json()).toMatchObject({ user: { email: 'nicki@example.com', name: 'Nicki' }, rows: [], rev: 0 });
  });
  test.each([
    ['someone not on the list', () => { vercel.email = 'stranger@example.com'; }, 'denied'],
    ['an unverified email', () => { vercel.verified = false; }, 'denied'],
    ['a token meant for another app', () => { vercel.aud = 'cl_other'; }, 'failed'],
    ['a replayed token', () => { vercel.nonce = 'old'; }, 'failed'],
    ['a refused code', () => { vercel.tokenStatus = 400; }, 'failed'],
  ])('refuses %s', async (_, spoil, reason) => {
    const a = app();
    const { cookie, state } = await start(a);
    spoil();
    const r = await a(new Request(`${ORIGIN}/api/auth/callback?code=abc&state=${state}`, { headers: { cookie } }));
    expect(r.headers.get('location')).toBe(`/?signin=${reason}`);
    expect(cookiesOf(r)).not.toContain('__Host-planner=');
  });
  test('refuses a callback that did not start in this browser', async () => {
    const a = app();
    const { state, cookie } = await start(a);
    expect((await a(new Request(`${ORIGIN}/api/auth/callback?code=abc&state=${state}`))).headers.get('location')).toBe('/?signin=failed');
    expect((await a(new Request(`${ORIGIN}/api/auth/callback?code=abc&state=wrong`, { headers: { cookie } }))).headers.get('location')).toBe('/?signin=failed');
  });
  test('says which settings are missing without showing any values', async () => {
    const r = await app({ clientSecret: undefined, sessionSecret: 'short' })(new Request(`${ORIGIN}/api/sync`));
    expect(r.status).toBe(503);
    const text = await r.text();
    expect(JSON.parse(text).missing).toEqual(['VERCEL_APP_CLIENT_SECRET', 'SESSION_SECRET']);
    expect(text).not.toContain('short"');
  });
  test('an empty allow-list lets nobody in', async () => {
    expect((await app({ allowedEmails: ' ' })(new Request(`${ORIGIN}/api/sync`))).status).toBe(503);
  });
});

describe('sessions', () => {
  test('no cookie, a forged cookie, an expired one and a removed person are all refused', async () => {
    const cookie = cookiesOf(await signIn());
    expect((await pull('')).status).toBe(401);
    expect((await pull(`${cookie}x`)).status).toBe(401);
    expect((await pull(cookie, 0, app({ sessionSecret: 'z'.repeat(32) }))).status).toBe(401);
    expect((await pull(cookie, 0, app({ allowedEmails: 'jay@example.com' }))).status).toBe(401);
    now += 31 * 86_400_000;
    expect((await pull(cookie)).status).toBe(401);
  });
  test('the sign-in cookie cannot be used as a session', async () => {
    const { cookie } = await start();
    expect((await pull(cookie.replace('__Host-planner-oauth=', '__Host-planner='))).status).toBe(401);
  });
  test('a token we signed for another purpose is not a session', async () => {
    const at = Math.floor(now / 1000);
    const token = (purpose: string) => new SignJWT({ email: 'nicki@example.com', name: 'Nicki' }).setProtectedHeader({ alg: 'HS256' }).setSubject('sub-nicki@example.com').setAudience(purpose).setIssuedAt(at).setExpirationTime(at + 600).sign(new TextEncoder().encode(config.sessionSecret));
    expect((await pull(`__Host-planner=${await token('session')}`)).status).toBe(200);
    expect((await pull(`__Host-planner=${await token('oauth')}`)).status).toBe(401);
  });
  test('regular use renews the session', async () => {
    const cookie = cookiesOf(await signIn());
    expect((await pull(cookie)).headers.getSetCookie()).toEqual([]);
    now += 2 * 86_400_000;
    const renewed = cookiesOf(await pull(cookie));
    now += 29 * 86_400_000;
    expect((await pull(renewed)).status).toBe(200);
  });
  test('signing out clears the cookie', async () => {
    const r = await app()(new Request(`${ORIGIN}/api/auth/logout`, { method: 'POST', headers: { 'x-requested-with': 'nickis-planner' } }));
    expect(r.headers.getSetCookie()[0]).toMatch(/^__Host-planner=;.*Max-Age=0/);
  });
});

describe('saving and loading', () => {
  test('saves, then returns only what changed since', async () => {
    const cookie = cookiesOf(await signIn());
    const saved = await (await push(cookie, [edit('A'), edit('B', 0, 't2')])).json();
    expect(saved.results).toEqual([{ kind: 'task', id: 't1', ok: true, rev: 1 }, { kind: 'task', id: 't2', ok: true, rev: 2 }]);
    expect((await (await pull(cookie)).json()).rows.map((r: { data: { title: string } }) => r.data.title)).toEqual(['A', 'B']);
    expect(await (await pull(cookie, 1)).json()).toMatchObject({ rev: 2, more: false, rows: [{ id: 't2', rev: 2 }] });
  });
  test('an edit made on an old version is refused and the saved one returned', async () => {
    const cookie = cookiesOf(await signIn());
    await push(cookie, [edit('A')]);
    await push(cookie, [edit('phone', 1)]);
    const r = await (await push(cookie, [edit('laptop', 1)])).json();
    expect(r.results).toMatchObject([{ ok: false, rev: 2, data: { title: 'phone' } }]);
  });
  test('sending the same edit twice after a lost reply is not a clash', async () => {
    const cookie = cookiesOf(await signIn());
    await push(cookie, [edit('A')]);
    expect((await (await push(cookie, [edit('A')])).json()).results).toEqual([{ kind: 'task', id: 't1', ok: true, rev: 1 }]);
  });
  test('deletions reach other devices', async () => {
    const cookie = cookiesOf(await signIn());
    await push(cookie, [edit('A')]);
    await push(cookie, [{ ...del('task', 't1'), base: 1 }]);
    expect((await (await pull(cookie, 1)).json()).rows).toEqual([{ kind: 'task', id: 't1', rev: 2, data: null }]);
  });
  test('one person never sees or changes another person’s records', async () => {
    const nicki = cookiesOf(await signIn());
    const jay = cookiesOf(await signIn('jay@example.com'));
    await push(nicki, [edit('private')]);
    expect((await (await pull(jay)).json()).rows).toEqual([]);
    expect((await (await push(jay, [edit('jay')])).json()).results[0].ok).toBe(true);
    expect((await (await pull(nicki)).json()).rows[0].data.title).toBe('private');
  });
  test('large planners arrive in pages with nothing skipped', async () => {
    const cookie = cookiesOf(await signIn());
    for (let b = 0; b < 6; b++) expect((await push(cookie, Array.from({ length: 200 }, (_, i) => edit('x', 0, `b${b}-${i}`)))).status).toBe(200);
    const seen = new Set<string>();
    let since = 0;
    for (let more = true, n = 0; more && n < 10; n++) {
      const page = await (await pull(cookie, since)).json();
      for (const r of page.rows) seen.add(r.id);
      ({ rev: since, more } = page);
    }
    expect(seen.size).toBe(1200);
  });
});

describe('refusing bad requests', () => {
  test.each([
    ['another site', { 'sec-fetch-site': 'cross-site' }, 403],
    ['a missing header', { 'x-requested-with': '' }, 403],
    ['another origin', { origin: 'https://evil.example' }, 403],
  ])('refuses writes from %s', async (_, headers, status) => {
    expect((await push(cookiesOf(await signIn()), [edit('A')], headers as Record<string, string>)).status).toBe(status);
  });
  test.each([
    ['an unknown kind', [{ kind: 'user', id: 'x', data: null, base: 0 }]],
    ['an extra field', [{ ...edit('A'), data: { ...task(), admin: true } }]],
    ['a mismatched id', [{ ...edit('A'), id: 'other' }]],
    ['a bad date', [{ ...edit('A'), data: { ...task(), when: '2027-13-45' } }]],
    ['a missing base', [put('task', task())]],
    ['too many changes', Array.from({ length: 201 }, (_, i) => edit('x', 0, `t${i}`))],
    ['not JSON', '{'],
    ['no list', '{}'],
  ])('refuses %s and stores nothing', async (_, changes) => {
    const cookie = cookiesOf(await signIn());
    expect((await push(cookie, changes)).status).toBe(400);
    expect((await (await pull(cookie)).json()).rows).toEqual([]);
  });
  test('refuses an oversized body', async () => expect((await push(cookiesOf(await signIn()), JSON.stringify({ changes: [], x: 'x'.repeat(4_100_000) }))).status).toBe(413));
  test('refuses a bad cursor and unknown addresses, and never caches', async () => {
    const cookie = cookiesOf(await signIn());
    expect((await pull(cookie, NaN)).status).toBe(400);
    expect((await app()(new Request(`${ORIGIN}/api/nope`))).status).toBe(404);
    expect((await pull(cookie)).headers.get('cache-control')).toBe('no-store');
  });
  test('a database failure is reported without its details', async () => {
    const cookie = cookiesOf(await signIn());
    const broken = createApp({ db: { query: async () => { throw new Error('password=hunter2'); } }, config, fetch: fakeVercel, now: () => now, log: () => {} });
    const r = await pull(cookie, 0, broken);
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('hunter2');
  });
});
