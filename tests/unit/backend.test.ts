// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from '@convex-dev/auth/test';
import { registerPassword } from '@convex-dev/auth/components/password/test';
import { registerUsername } from '@convex-dev/auth/components/username/test';
import { register as registerRateLimiter } from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '../../convex/_generated/api.js';
import schema from '../../convex/schema.ts';
import { del, put } from '../../src/core/model/types.ts';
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
