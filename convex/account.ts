import { DEFAULT_MIN_PASSWORD_LENGTH } from '@convex-dev/auth/methods/username-password';
import type { FunctionReturnType } from 'convex/server';
import { ConvexError, v, type Infer } from 'convex/values';
import { components, internal } from './_generated/api.js';
import type { Id } from './_generated/dataModel.js';
import { internalMutation, mutation, query, type MutationCtx } from './_generated/server.js';
import { limiter, requireUser, sha256, usernameOf } from './lib/core.ts';
import { erasePhotos } from './profile.ts';

/** No I, L, O or U, so a code copied by hand is hard to misread. 20 characters is 100 random bits. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => LETTERS[b % 32]).join('').replace(/.{5}(?=.)/g, '$&-');
const hashCode = async (typed: string) => {
  const plain = typed.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return sha256(plain);
};
async function signOutEverywhere(ctx: MutationCtx, userId: string) {
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
  await ctx.runMutation(components.auth.public.revokeSessions, { sessionIds: sessions.map((s) => s.sessionId) });
}
async function replaceCode(ctx: MutationCtx, id: Id<'users'>) {
  const code = newCode();
  await ctx.db.patch('users', id, { recovery: await hashCode(code) });
  return code;
}
const problem = v.union(v.literal('RATE_LIMITED'), v.literal('INVALID_CREDENTIALS'));
type Problem = Infer<typeof problem>;

/** Null when the password is right, otherwise why not. */
async function passwordProblem(ctx: MutationCtx, userId: string, password: string): Promise<Problem | null> {
  const r = await ctx.runMutation(components.authPassword.public.verifyPassword, { userId, password });
  return r.success ? null : r.userError.error === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'INVALID_CREDENTIALS';
}

/** Shown once. The first code needs only a session; replacing one also needs the password. */
export const createRecoveryCode = mutation({
  args: { password: v.optional(v.string()) },
  returns: v.union(v.object({ code: v.string() }), v.object({ code: v.null(), error: problem })),
  handler: async (ctx, { password }): Promise<{ code: string } | { code: null; error: Problem }> => {
    const user = await requireUser(ctx);
    if (user.recovery) {
      const error = password === undefined ? 'INVALID_CREDENTIALS' : await passwordProblem(ctx, user._id, password);
      if (error) return { code: null, error };
    }
    return { code: await replaceCode(ctx, user._id) };
  },
});

type WeakPassword = Extract<FunctionReturnType<typeof components.authPassword.public._internal_dangerous_setPassword>, { success: false }>['userError'];
type RecoverError = WeakPassword | { error: 'INVALID_CODE' } | { error: 'RATE_LIMITED'; retryAfterMs: number };
type RecoverResult = { status: 'complete'; code: string } | { status: 'error'; userError: RecoverError };

/** For a forgotten password. Every way of being wrong gives the same answer. On success the person signs in with the new password. */
export const recover = mutation({
  args: { username: v.string(), code: v.string(), newPassword: v.string() },
  handler: async (ctx, { username, code, newPassword }): Promise<RecoverResult> => {
    const refuse = (userError: RecoverError): RecoverResult => ({ status: 'error', userError });
    const allowed = await limiter.limit(ctx, 'recover', { key: username.normalize('NFKC').toLowerCase().slice(0, 100) });
    if (!allowed.ok) return refuse({ error: 'RATE_LIMITED', retryAfterMs: allowed.retryAfter });
    const userId = (await ctx.runQuery(components.authUsername.public.getUserIdByUsername, { username })) as Id<'users'> | null;
    const user = userId && (await ctx.db.get('users', userId));
    if (!user?.recovery || user.recovery !== (await hashCode(code))) return refuse({ error: 'INVALID_CODE' });

    const set = await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, { userId: user._id, password: newPassword, minimumLength: DEFAULT_MIN_PASSWORD_LENGTH });
    if (!set.success) return refuse(set.userError);
    await signOutEverywhere(ctx, user._id);
    return { status: 'complete', code: await replaceCode(ctx, user._id) };
  },
});

/** Which buttons to offer. Each appears once its keys are set in Convex. */
export const signInOptions = query({
  args: {},
  returns: v.object({ google: v.boolean(), apple: v.boolean() }),
  handler: async () => {
    const has = (...names: string[]) => names.every((n) => !!process.env[n]);
    return { google: has('AUTH_GOOGLE_CLIENT_ID', 'AUTH_GOOGLE_CLIENT_SECRET'), apple: has('AUTH_APPLE_CLIENT_ID', 'AUTH_APPLE_TEAM_ID', 'AUTH_APPLE_KEY_ID', 'AUTH_APPLE_PRIVATE_KEY') };
  },
});

/** The password is needed from anyone who has one. */
export const deleteAccount = mutation({
  args: { password: v.optional(v.string()) },
  returns: v.union(v.object({ success: v.literal(true) }), v.object({ success: v.literal(false), error: problem })),
  handler: async (ctx, { password }): Promise<{ success: true } | { success: false; error: Problem }> => {
    const user = await requireUser(ctx);
    const username = await usernameOf(ctx, user._id);
    if (username) {
      const error = await passwordProblem(ctx, user._id, password ?? '');
      if (error) return { success: false, error };
    }
    await signOutEverywhere(ctx, user._id);
    await ctx.runMutation(components.authGoogle.provider.deleteUser, { userId: user._id });
    await ctx.runMutation(components.authApple.provider.deleteUser, { userId: user._id });
    await erasePhotos(ctx, user._id);
    if (username) {
      await ctx.runMutation(components.authUsername.public.deleteUsername, { userId: user._id });
      // The password component cannot delete a row, so what is left is the hash of a random value nobody has.
      await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, { userId: user._id, password: newCode() + newCode(), minimumLength: DEFAULT_MIN_PASSWORD_LENGTH });
    }
    await ctx.db.delete('users', user._id);
    await ctx.scheduler.runAfter(0, internal.account.eraseItems, { owner: user._id });
    return { success: true };
  },
});

/** Removes a deleted account's records in steps small enough for one transaction each. */
export const eraseItems = internalMutation({
  args: { owner: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { owner }): Promise<null> => {
    const { page, isDone } = await ctx.db.query('items').withIndex('by_rev', (q) => q.eq('owner', owner)).paginate({ numItems: 300, cursor: null, maximumBytesRead: 4_000_000 });
    for (const row of page) await ctx.db.delete('items', row._id);
    if (!isDone) await ctx.scheduler.runAfter(0, internal.account.eraseItems, { owner });
    return null;
  },
});

/** For the owner, when someone loses both password and code: npx convex run account:issueRecoveryCode '{"username":"..."}' --prod */
export const issueRecoveryCode = internalMutation({
  args: { username: v.string() },
  returns: v.string(),
  handler: async (ctx, { username }): Promise<string> => {
    const id = (await ctx.runQuery(components.authUsername.public.getUserIdByUsername, { username })) as Id<'users'> | null;
    if (!id) throw new ConvexError({ code: 'no_such_user' });
    return replaceCode(ctx, id);
  },
});
