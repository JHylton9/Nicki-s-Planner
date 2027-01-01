import type { FunctionReference } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import { api, components } from './_generated/api.js';
import { mutation } from './_generated/server.js';
import { requireUser, sha256, usernameOf } from './lib/core.ts';

/*
 * Adds Google or Apple to an account that already exists. The browser leaves and comes back without its session, so
 * who asked is remembered under the flow's secret `state`. Finishing marks that record active, runs the ordinary
 * sign-in, and removes it, all in one transaction: users.ts sees the mark, and no other request ever can.
 */
const VALID_MS = 15 * 60_000;
type Started = { redirect: string; state: string };
type Completed =
  | { status: 'complete'; tokens: { accessToken: string; refreshToken: string; refreshTokenExpiresAt: number; userId: string } }
  | { status: 'error'; userError: { error: 'INVALID_CODE' } };
type StartRef = FunctionReference<'mutation', 'public', { redirectTo: string }, Started>;
type CompleteRef = FunctionReference<'mutation', 'public', { code: string; state: string }, Completed>;
const METHODS: Record<'google' | 'apple', { start: StartRef; complete: CompleteRef }> = {
  google: { start: api.auth.startSignInWithGoogle, complete: api.auth.completeSignInWithGoogle },
  apple: { start: api.auth.startSignInWithApple, complete: api.auth.completeSignInWithApple },
};

const start = (method: keyof typeof METHODS) =>
  mutation({
    args: { redirectTo: v.string() },
    handler: async (ctx, { redirectTo }): Promise<Started> => {
      const user = await requireUser(ctx);
      const started: Started = await ctx.runMutation(METHODS[method].start, { redirectTo });
      for (const old of await ctx.db.query('connections').withIndex('by_owner', (q) => q.eq('owner', user._id)).collect()) await ctx.db.delete('connections', old._id);
      await ctx.db.insert('connections', { owner: user._id, stateHash: await sha256(started.state), expiresAt: Date.now() + VALID_MS, active: false });
      return started;
    },
  });
const complete = (method: keyof typeof METHODS) =>
  mutation({
    args: { code: v.string(), state: v.string() },
    handler: async (ctx, args): Promise<Completed> => {
      const stateHash = await sha256(args.state);
      const asked = await ctx.db.query('connections').withIndex('by_state', (q) => q.eq('stateHash', stateHash)).unique();
      if (!asked || asked.expiresAt < Date.now()) return { status: 'error', userError: { error: 'INVALID_CODE' } };
      await ctx.db.patch('connections', asked._id, { active: true });
      const result: Completed = await ctx.runMutation(METHODS[method].complete, args);
      await ctx.db.delete('connections', asked._id);
      // Throwing undoes the sign-in as well.
      if (result.status === 'complete' && result.tokens.userId !== asked.owner) throw new ConvexError({ code: 'already_used' });
      return result;
    },
  });

export const startGoogle = start('google');
export const completeGoogle = complete('google');
export const startApple = start('apple');
export const completeApple = complete('apple');

export const disconnect = mutation({
  args: { method: v.union(v.literal('google'), v.literal('apple')) },
  returns: v.null(),
  handler: async (ctx, { method }): Promise<null> => {
    const user = await requireUser(ctx);
    const other = method === 'google' ? user.apple : user.google;
    if (!other && !(await usernameOf(ctx, user._id))) throw new ConvexError({ code: 'only_way_in' });
    await ctx.runMutation(method === 'google' ? components.authGoogle.provider.deleteUser : components.authApple.provider.deleteUser, { userId: user._id });
    await ctx.db.patch('users', user._id, { [method]: undefined });
    return null;
  },
});
