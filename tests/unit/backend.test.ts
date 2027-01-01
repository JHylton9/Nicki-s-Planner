// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from '@convex-dev/auth/test';
import { registerAppleOauth } from '@convex-dev/auth/components/apple/test';
import { registerGoogleOauth } from '@convex-dev/auth/components/google/test';
import { registerPassword } from '@convex-dev/auth/components/password/test';
import { registerUsername } from '@convex-dev/auth/components/username/test';
import { register as registerRateLimiter } from '@convex-dev/rate-limiter/test';
import { componentsGeneric } from 'convex/server';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '../../convex/_generated/api.js';
import schema from '../../convex/schema.ts';
import { del, put } from '../../src/core/model/types.ts';
import { encryptTicketPayload } from '../../node_modules/@convex-dev/auth/src/lib/oauth/crypto.ts';
import { PHOTO_LIMITS } from '../../src/core/model/photos.ts';
import { task } from './builders.ts';

const PASSWORD = 'correct horse battery';
const NEW_PASSWORD = 'a different long one';
const modules = import.meta.glob('../../convex/**/*.{ts,js}');

function backend() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerPassword(t);
  registerUsername(t);
  registerRateLimiter(t, 'rateLimiter');
  registerGoogleOauth(t);
  registerAppleOauth(t);
  const as = (tokens: { accessToken: string }) => t.withIdentity(sessionIdentity(tokens));
  const signUp = async (username: string, password = PASSWORD) => {
    const r = await t.mutation(api.auth.signUpWithUsernamePassword, { username, password });
    if (r.status !== 'complete') throw new Error(r.userError.error);
    return as(r.tokens);
  };
  const signIn = (username: string, password = PASSWORD) => t.mutation(api.auth.signInWithUsernamePassword, { username, password });
  return { t, as, signUp, signIn };
}
type Person = Awaited<ReturnType<ReturnType<typeof backend>['signUp']>>;
const t1 = (title: string, id = 't1') => ({ ...put('task', task({ id, title })), base: 0 });
const push = (who: Person, ...changes: unknown[]) => who.mutation(api.sync.push, { changes });
const pull = (who: Person, since = 0) => who.query(api.sync.pull, { since });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('CONVEX_CLOUD_URL', 'https://test.convex.cloud');
  vi.stubEnv('CONVEX_SITE_URL', 'https://test.convex.site');
  // Where the component is served, as httpPrefix does when deployed.
  vi.stubEnv('CONVEX_SITE_URL', 'https://test.convex.site/oauth/google');
  vi.stubEnv('CLIENT_ID', 'client');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('accounts', () => {
  test('a new person gets an empty planner of their own', async () => {
    const { signUp } = backend();
    const nicki = await signUp('Nicki');
    expect(await nicki.query(api.sync.head, {})).toMatchObject({ rev: 0, user: { name: 'Nicki' }, recovery: false });
    expect(await pull(nicki)).toMatchObject({ rev: 0, more: false, rows: [] });
  });
  test('names are unique whatever their case, and weak passwords are refused', async () => {
    const { signUp } = backend();
    await signUp('Nicki');
    await expect(signUp('nicki')).rejects.toThrow('USERNAME_TAKEN');
    await expect(signUp('sam', 'short')).rejects.toThrow('PASSWORD_TOO_SHORT');
  });
  test('the wrong password is refused and guessing is slowed down', async () => {
    const { signUp, signIn } = backend();
    await signUp('nicki');
    expect(await signIn('nicki', 'not the password')).toMatchObject({ status: 'error', userError: { error: 'INVALID_CREDENTIALS' } });
    for (let i = 0; i < 4; i++) await signIn('nicki', 'not the password');
    expect(await signIn('nicki')).toMatchObject({ status: 'error', userError: { error: 'RATE_LIMITED' } });
  });
  test('the owner can close sign-ups', async () => {
    const { signUp } = backend();
    vi.stubEnv('SIGNUPS', 'closed');
    await expect(signUp('stranger')).rejects.toThrow('signups_closed');
  });
  test('sign-ups are limited so nobody can flood the planner', async () => {
    const { signUp } = backend();
    const tries = [];
    for (let i = 0; i < 45; i++) tries.push(await signUp(`p${i}`).then(() => 'ok', (e: Error) => e.message));
    expect(tries.filter((x) => x === 'ok')).toHaveLength(40);
    expect(tries.at(-1)).toContain('signups_busy');
  });
});

describe('recovery codes', () => {
  test('a code sets a new password, signs other devices out, and works once', async () => {
    const { t, as, signUp, signIn } = backend();
    const old = await signUp('nicki');
    await push(old, t1('Kept'));
    const { code } = await old.mutation(api.account.createRecoveryCode, {});
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/);

    const r = await t.mutation(api.account.recover, { username: 'NICKI', code: code!.toLowerCase().replaceAll('-', ' '), newPassword: NEW_PASSWORD });
    if (r.status !== 'complete') throw new Error('not recovered');
    await expect(pull(old)).rejects.toThrow('signed_out');
    expect(await signIn('nicki')).toMatchObject({ status: 'error' });
    const back = await signIn('nicki', NEW_PASSWORD);
    if (back.status !== 'complete') throw new Error('not signed in');
    expect((await pull(as(back.tokens))).rows).toHaveLength(1);
    expect(await t.mutation(api.account.recover, { username: 'nicki', code: code!, newPassword: NEW_PASSWORD })).toMatchObject({ status: 'error', userError: { error: 'INVALID_CODE' } });
    expect(r.code).not.toBe(code);
  });
  test('a wrong code, an unknown name and a person without a code all look the same', async () => {
    const { t, signUp } = backend();
    const nicki = await signUp('nicki');
    await signUp('sam');
    await nicki.mutation(api.account.createRecoveryCode, {});
    for (const username of ['nicki', 'nobody', 'sam']) {
      expect(await t.mutation(api.account.recover, { username, code: 'AAAAA-AAAAA-AAAAA-AAAAA', newPassword: NEW_PASSWORD })).toEqual({ status: 'error', userError: { error: 'INVALID_CODE' } });
    }
  });
  test('a weak new password does not use up the code, and guessing codes is slowed down', async () => {
    const { t, signUp } = backend();
    const { code } = await (await signUp('nicki')).mutation(api.account.createRecoveryCode, {});
    const recover = (c: string, newPassword: string) => t.mutation(api.account.recover, { username: 'nicki', code: c, newPassword });
    expect(await recover(code!, 'short')).toMatchObject({ userError: { error: 'PASSWORD_TOO_SHORT' } });
    expect(await recover(code!, NEW_PASSWORD)).toMatchObject({ status: 'complete' });
    for (let i = 0; i < 5; i++) await recover('AAAAA-AAAAA-AAAAA-AAAAA', NEW_PASSWORD);
    expect(await recover('AAAAA-AAAAA-AAAAA-AAAAA', NEW_PASSWORD)).toMatchObject({ userError: { error: 'RATE_LIMITED' } });
  });
  test('replacing a code needs the password', async () => {
    const { signUp } = backend();
    const nicki = await signUp('nicki');
    await nicki.mutation(api.account.createRecoveryCode, {});
    expect(await nicki.mutation(api.account.createRecoveryCode, {})).toMatchObject({ code: null });
    expect(await nicki.mutation(api.account.createRecoveryCode, { password: 'not the password' })).toMatchObject({ code: null });
    expect((await nicki.mutation(api.account.createRecoveryCode, { password: PASSWORD })).code).toBeTruthy();
  });
  test('the owner can issue a code for someone who lost theirs', async () => {
    const { t, signUp } = backend();
    await signUp('nicki');
    const code = await t.mutation(internal.account.issueRecoveryCode, { username: 'nicki' });
    expect(await t.mutation(api.account.recover, { username: 'nicki', code, newPassword: NEW_PASSWORD })).toMatchObject({ status: 'complete' });
  });
});

describe('deleting an account', () => {
  test('needs the password, then removes everything and frees the name', async () => {
    const { t, signUp, signIn } = backend();
    const nicki = await signUp('nicki');
    const sam = await signUp('sam');
    await push(nicki, ...Array.from({ length: 200 }, (_, i) => t1('x', `t${i}`)));
    await push(nicki, ...Array.from({ length: 200 }, (_, i) => t1('x', `u${i}`)));
    await push(sam, t1('Sam’s'));
    expect(await nicki.mutation(api.account.deleteAccount, { password: 'not the password' })).toMatchObject({ success: false });
    expect(await nicki.mutation(api.account.deleteAccount, { password: PASSWORD })).toEqual({ success: true });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    await expect(pull(nicki)).rejects.toThrow('signed_out');
    expect(await signIn('nicki')).toMatchObject({ userError: { error: 'USER_NOT_FOUND' } });
    expect(await t.run(async (ctx) => (await ctx.db.query('items').collect()).length)).toBe(1);
    expect((await pull(sam)).rows).toHaveLength(1);
    expect((await pull(await signUp('nicki'))).rows).toEqual([]);
  });
});

describe('saving and loading', () => {
  test('nothing is readable or writable while signed out', async () => {
    const { t } = backend();
    await expect(t.query(api.sync.head, {})).resolves.toBeNull();
    await expect(t.query(api.sync.pull, { since: 0 })).rejects.toThrow('signed_out');
    await expect(t.mutation(api.sync.push, { changes: [t1('A')] })).rejects.toThrow('signed_out');
  });
  test('saves, then returns only what changed since', async () => {
    const nicki = await backend().signUp('nicki');
    expect(await push(nicki, t1('A'), t1('B', 't2'))).toMatchObject([{ id: 't1', ok: true, rev: 1 }, { id: 't2', ok: true, rev: 2 }]);
    expect(await nicki.query(api.sync.head, {})).toMatchObject({ rev: 2 });
    expect(await pull(nicki, 1)).toMatchObject({ rev: 2, more: false, rows: [{ kind: 'task', id: 't2', rev: 2, data: { title: 'B' } }] });
  });
  test('an edit made on an old version is refused and the saved one returned', async () => {
    const nicki = await backend().signUp('nicki');
    await push(nicki, t1('A'));
    await push(nicki, { ...t1('B'), base: 1 });
    expect(await push(nicki, { ...t1('C'), base: 1 })).toMatchObject([{ ok: false, rev: 2, data: { title: 'B' } }]);
    expect((await pull(nicki)).rows[0].data).toMatchObject({ title: 'B' });
  });
  test('sending the same edit twice after a lost reply is not a clash', async () => {
    const nicki = await backend().signUp('nicki');
    await push(nicki, t1('A'));
    const shuffled = Object.fromEntries(Object.entries(t1('A').data!).reverse());
    expect(await push(nicki, { ...t1('A'), data: shuffled })).toMatchObject([{ ok: true, rev: 1 }]);
  });
  test('deletions reach other devices but not new ones', async () => {
    const nicki = await backend().signUp('nicki');
    await push(nicki, t1('A'));
    await push(nicki, { ...del('task', 't1'), base: 1 });
    expect((await pull(nicki, 1)).rows).toMatchObject([{ id: 't1', rev: 2, data: null }]);
    expect(await pull(nicki, 0)).toMatchObject({ rev: 2, rows: [] });
  });
  test('one person never sees or changes another person’s records', async () => {
    const { signUp } = backend();
    const nicki = await signUp('nicki');
    const sam = await signUp('sam');
    await push(nicki, t1('Nicki’s'));
    expect(await push(sam, t1('Sam’s'))).toMatchObject([{ ok: true, rev: 1 }]);
    expect((await pull(nicki)).rows).toMatchObject([{ data: { title: 'Nicki’s' } }]);
    expect((await pull(sam)).rows).toMatchObject([{ data: { title: 'Sam’s' } }]);
  });
  test('large planners arrive in pages with nothing skipped', async () => {
    const nicki = await backend().signUp('nicki');
    for (let b = 0; b < 6; b++) await push(nicki, ...Array.from({ length: 200 }, (_, i) => t1('x', `t${b}-${i}`)));
    const seen = new Set<string>();
    let since = 0;
    let pages = 0;
    for (let more = true; more; pages++) {
      const p = await pull(nicki, since);
      for (const r of p.rows) seen.add(r.id);
      [since, more] = [p.rev, p.more];
    }
    expect(seen.size).toBe(1200);
    expect(since).toBe(1200);
    expect(pages).toBeGreaterThan(1);
  });
  test.each([
    ['a wrong shape', { ...t1('A'), data: { id: 't1' } }],
    ['an unknown kind', { kind: 'users', id: 'x', data: null, base: 0 }],
    ['no revision', { ...t1('A'), base: undefined }],
    ['a record too large to store', { ...put('event', { id: 'e', calendarId: 'c', uid: 'u', title: '', notes: '', location: '', allDay: true, start: '2027-01-01', end: '2027-01-02', tz: null, rrule: null, exdates: [], rdates: [], overrides: Array.from({ length: 1000 }, () => ({ at: '2027-01-01', start: '2027-01-01', end: '2027-01-02', title: 'x'.repeat(1000), location: '', cancelled: false })), projectId: null, missing: false }), base: 0 }],
  ])('refuses %s and saves nothing from the same request', async (_, bad) => {
    const nicki = await backend().signUp('nicki');
    await expect(push(nicki, t1('Fine', 'ok'), bad)).rejects.toThrow('bad_request');
    expect((await pull(nicki)).rows).toEqual([]);
  });
  test('refuses too many changes at once', async () => {
    const nicki = await backend().signUp('nicki');
    await expect(push(nicki, ...Array.from({ length: 201 }, (_, i) => t1('x', `t${i}`)))).rejects.toThrow('bad_request');
  });
  test('a full account can still delete but not add', async () => {
    const { t, signUp } = backend();
    const nicki = await signUp('nicki');
    await push(nicki, t1('A'));
    await t.run(async (ctx) => {
      const u = (await ctx.db.query('users').first())!;
      await ctx.db.patch(u._id, { bytes: 50_000_000 });
    });
    await expect(push(nicki, t1('B', 't2'))).rejects.toThrow('storage_full');
    expect(await push(nicki, { ...del('task', 't1'), base: 1 })).toMatchObject([{ ok: true }]);
  });
});

const HOME = 'https://planner-nu-amber.vercel.app/';
const hash = async (x: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x)))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** What Google's answer leaves behind just before the browser comes back. */
async function googleSays(t: ReturnType<typeof backend>['t'], state: string, sub: string, name = 'Nicki Hill') {
  const code = `code-${sub}-${state}`;
  await t.mutation((componentsGeneric() as any).authGoogle.provider.createTicket, {
    stateHash: await hash(state), ticketCodeHash: await hash(code), encryptedPayload: await encryptTicketPayload(code, JSON.stringify({ claims: { sub, name, email: 'n@example.com', email_verified: true } })),
  });
  return { code, state };
}

describe('Google and Apple', () => {
  test('the first visit makes a planner and the next one opens it', async () => {
    const { t, as } = backend();
    const visit = async () => {
      const { state } = await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: HOME });
      const r = await t.mutation(api.auth.completeSignInWithGoogle, await googleSays(t, state, 'g1'));
      if (r.status !== 'complete') throw new Error('refused');
      return as(r.tokens);
    };
    await push(await visit(), t1('Mine'));
    const again = await visit();
    expect((await pull(again)).rows).toHaveLength(1);
    // There is no password to forget, so nothing nags about a recovery code.
    expect(await again.query(api.sync.head, {})).toMatchObject({ user: { name: 'Nicki Hill' }, recovery: true });
    expect(await again.query(api.profile.get, {})).toMatchObject({ name: 'Nicki Hill', password: false, google: true, apple: false });
  });
  test('it returns only to our own site', async () => {
    await expect(backend().t.mutation(api.auth.startSignInWithGoogle, { redirectTo: 'https://evil.example/' })).rejects.toThrow();
  });
  test('closed sign-ups stop new people but not returning ones', async () => {
    const { t } = backend();
    const visit = async (sub: string) => t.mutation(api.auth.completeSignInWithGoogle, await googleSays(t, (await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: HOME })).state, sub));
    await visit('g1');
    vi.stubEnv('SIGNUPS', 'closed');
    await expect(visit('g2')).rejects.toThrow('signups_closed');
    expect(await visit('g1')).toMatchObject({ status: 'complete' });
  });
  test('connecting Google opens the planner the person already has', async () => {
    const { t, as, signUp, signIn } = backend();
    const nicki = await signUp('nicki');
    await push(nicki, t1('Mine'));
    const { state } = await nicki.mutation(api.connect.startGoogle, { redirectTo: `${HOME}account` });
    // The browser comes back with no session attached to the request.
    const r = await t.mutation(api.connect.completeGoogle, await googleSays(t, state, 'g1'));
    if (r.status !== 'complete') throw new Error('refused');
    expect((await pull(as(r.tokens))).rows).toHaveLength(1);
    const later = await t.mutation(api.auth.completeSignInWithGoogle, await googleSays(t, (await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: HOME })).state, 'g1'));
    if (later.status !== 'complete') throw new Error('refused');
    expect((await pull(as(later.tokens))).rows).toHaveLength(1);
    expect(await signIn('nicki')).toMatchObject({ status: 'complete' });
    expect(await nicki.query(api.profile.get, {})).toMatchObject({ name: 'nicki', password: true, google: true });
    // Nothing is left over that would send the next new person into this planner.
    const stranger = await t.mutation(api.auth.completeSignInWithGoogle, await googleSays(t, (await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: HOME })).state, 'g2'));
    if (stranger.status !== 'complete') throw new Error('refused');
    expect((await pull(as(stranger.tokens))).rows).toEqual([]);
  });
  test('a Google account that already has its own planner cannot be connected to another', async () => {
    const { t, signUp } = backend();
    await t.mutation(api.auth.completeSignInWithGoogle, await googleSays(t, (await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: HOME })).state, 'g1'));
    const nicki = await signUp('nicki');
    const { state } = await nicki.mutation(api.connect.startGoogle, { redirectTo: HOME });
    await expect(t.mutation(api.connect.completeGoogle, await googleSays(t, state, 'g1'))).rejects.toThrow('already_used');
    expect(await nicki.query(api.profile.get, {})).toMatchObject({ google: false });
  });
  test('a connection has to be finished soon after it was asked for', async () => {
    const { t, signUp } = backend();
    const nicki = await signUp('nicki');
    const { state } = await nicki.mutation(api.connect.startGoogle, { redirectTo: HOME });
    vi.setSystemTime(Date.now() + 16 * 60_000);
    expect(await t.mutation(api.connect.completeGoogle, await googleSays(t, state, 'g1'))).toMatchObject({ status: 'error' });
    // Neither connected nor turned into a second person.
    const people = await t.run((ctx) => ctx.db.query('users').collect());
    expect(people.map((u) => !!u.google)).toEqual([false]);
  });
  test('connecting needs a session, and an ordinary sign-in cannot be finished as a connection', async () => {
    const { t } = backend();
    await expect(t.mutation(api.connect.startGoogle, { redirectTo: HOME })).rejects.toThrow('signed_out');
    const { state } = await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: HOME });
    expect(await t.mutation(api.connect.completeGoogle, await googleSays(t, state, 'g1'))).toMatchObject({ status: 'error' });
  });
  test('disconnecting is refused when it is the only way in', async () => {
    const { t, as, signUp } = backend();
    const r = await t.mutation(api.auth.completeSignInWithGoogle, await googleSays(t, (await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: HOME })).state, 'g1'));
    if (r.status !== 'complete') throw new Error('refused');
    await expect(as(r.tokens).mutation(api.connect.disconnect, { method: 'google' })).rejects.toThrow('only_way_in');
    const nicki = await signUp('nicki');
    await t.mutation(api.connect.completeGoogle, await googleSays(t, (await nicki.mutation(api.connect.startGoogle, { redirectTo: HOME })).state, 'g2'));
    await nicki.mutation(api.connect.disconnect, { method: 'google' });
    expect(await nicki.query(api.profile.get, {})).toMatchObject({ google: false });
  });
  test('someone without a password can delete their account, and Google then starts afresh', async () => {
    const { t, as } = backend();
    const visit = async () => {
      const r = await t.mutation(api.auth.completeSignInWithGoogle, await googleSays(t, (await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: HOME })).state, 'g1'));
      if (r.status !== 'complete') throw new Error('refused');
      return as(r.tokens);
    };
    const nicki = await visit();
    await push(nicki, t1('Mine'));
    expect(await nicki.mutation(api.account.deleteAccount, {})).toEqual({ success: true });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await pull(await visit())).rows).toEqual([]);
  });
  test('someone with a password cannot skip it when deleting', async () => {
    const nicki = await backend().signUp('nicki');
    expect(await nicki.mutation(api.account.deleteAccount, {})).toMatchObject({ success: false });
  });
  test('the buttons are offered only once their keys are set', async () => {
    const { t } = backend();
    expect(await t.query(api.account.signInOptions, {})).toEqual({ google: false, apple: false });
    vi.stubEnv('AUTH_GOOGLE_CLIENT_ID', 'a');
    vi.stubEnv('AUTH_GOOGLE_CLIENT_SECRET', 'b');
    expect(await t.query(api.account.signInOptions, {})).toEqual({ google: true, apple: false });
  });
});

describe('profile and backgrounds', () => {
  const store = (t: ReturnType<typeof backend>['t'], bytes = 10, type = 'image/webp') => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })));
  const kept = (t: ReturnType<typeof backend>['t']) => t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).length);

  test('a name can be chosen, and clearing it goes back to the username', async () => {
    const nicki = await backend().signUp('nicki');
    await nicki.mutation(api.profile.setName, { name: '  Nicki Hill ' });
    expect(await nicki.query(api.profile.get, {})).toMatchObject({ name: 'Nicki Hill', username: 'nicki' });
    await nicki.mutation(api.profile.setName, { name: ' ' });
    expect(await nicki.query(api.profile.get, {})).toMatchObject({ name: 'nicki' });
    await expect(nicki.mutation(api.profile.setName, { name: 'x'.repeat(61) })).rejects.toThrow('bad_request');
  });
  test('a background is kept, chosen and removed with its file', async () => {
    const { t, signUp } = backend();
    const nicki = await signUp('nicki');
    const { id } = (await nicki.mutation(api.profile.addPhoto, { kind: 'background', file: await store(t), dim: 0.3 })) as { id: string };
    await nicki.mutation(api.profile.setBackground, { choice: `photo:${id}` });
    expect(await nicki.query(api.profile.get, {})).toMatchObject({ background: `photo:${id}`, photos: [{ id, dim: 0.3 }] });
    await nicki.mutation(api.profile.removePhoto, { id: id as any });
    expect(await nicki.query(api.profile.get, {})).toMatchObject({ background: 'site:low-tide', photos: [] });
    await nicki.mutation(api.profile.setBackground, { choice: 'daily' });
    expect(await nicki.query(api.profile.get, {})).toMatchObject({ background: 'daily' });
    expect(await kept(t)).toBe(0);
  });
  test('a new profile photo replaces the old one', async () => {
    const { t, signUp } = backend();
    const nicki = await signUp('nicki');
    await nicki.mutation(api.profile.addPhoto, { kind: 'avatar', file: await store(t), dim: 0 });
    await nicki.mutation(api.profile.addPhoto, { kind: 'avatar', file: await store(t), dim: 0 });
    expect(await kept(t)).toBe(1);
    expect((await nicki.query(api.profile.get, {}))?.avatar?.url).toBeTruthy();
  });
  test.each([
    ['too large', PHOTO_LIMITS.avatar.bytes + 1, 'image/webp'],
    ['not a picture', 10, 'text/html'],
    ['an SVG, which can hold scripts', 10, 'image/svg+xml'],
  ])('a file that is %s is refused and not kept', async (_, bytes, type) => {
    const { t, signUp } = backend();
    const nicki = await signUp('nicki');
    expect(await nicki.mutation(api.profile.addPhoto, { kind: 'avatar', file: await store(t, bytes, type), dim: 0 })).toMatchObject({ id: null });
    expect(await kept(t)).toBe(0);
  });
  test('each person has a limited number of backgrounds', async () => {
    const { t, signUp } = backend();
    const nicki = await signUp('nicki');
    for (let i = 0; i < PHOTO_LIMITS.background.count; i++) await nicki.mutation(api.profile.addPhoto, { kind: 'background', file: await store(t), dim: 0 });
    expect(await nicki.mutation(api.profile.addPhoto, { kind: 'background', file: await store(t), dim: 0 })).toMatchObject({ id: null, problem: 'too_many' });
  });
  test('nobody can use, choose or remove another person’s photo', async () => {
    const { t, signUp } = backend();
    const nicki = await signUp('nicki');
    const sam = await signUp('sam');
    const file = await store(t);
    const { id } = (await nicki.mutation(api.profile.addPhoto, { kind: 'background', file, dim: 0 })) as { id: any };
    expect(await sam.mutation(api.profile.addPhoto, { kind: 'background', file, dim: 0 })).toMatchObject({ id: null });
    await expect(sam.mutation(api.profile.setBackground, { choice: `photo:${id}` })).rejects.toThrow('bad_request');
    await expect(sam.mutation(api.profile.removePhoto, { id })).rejects.toThrow('bad_request');
    expect(await kept(t)).toBe(1);
    expect((await sam.query(api.profile.get, {}))?.photos).toEqual([]);
  });
  test('uploading needs a session, is limited, and can be switched off', async () => {
    const { t, signUp } = backend();
    await expect(t.mutation(api.profile.uploadUrl, {})).rejects.toThrow('signed_out');
    const nicki = await signUp('nicki');
    vi.stubEnv('UPLOADS', 'closed');
    await expect(nicki.mutation(api.profile.uploadUrl, {})).rejects.toThrow('uploads_closed');
    vi.stubEnv('UPLOADS', '');
    for (let i = 0; i < 30; i++) await nicki.mutation(api.profile.uploadUrl, {});
    await expect(nicki.mutation(api.profile.uploadUrl, {})).rejects.toThrow('uploads_busy');
  });
  test('deleting the account deletes its photos', async () => {
    const { t, signUp } = backend();
    const nicki = await signUp('nicki');
    await nicki.mutation(api.profile.addPhoto, { kind: 'background', file: await store(t), dim: 0 });
    await nicki.mutation(api.account.deleteAccount, { password: PASSWORD });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await kept(t)).toBe(0);
    expect(await t.run((ctx) => ctx.db.query('photos').collect())).toEqual([]);
  });
  test('uploads nobody finished are cleared after a day, and used ones are kept', async () => {
    const { t, signUp } = backend();
    const nicki = await signUp('nicki');
    await nicki.mutation(api.profile.addPhoto, { kind: 'background', file: await store(t), dim: 0 });
    await store(t);
    await t.mutation(internal.profile.sweep, {});
    expect(await kept(t)).toBe(2);
    vi.setSystemTime(Date.now() + 2 * 86_400_000);
    await t.mutation(internal.profile.sweep, {});
    expect(await kept(t)).toBe(1);
  });
});
