import { vAppleProfile } from '@convex-dev/auth/methods/apple/server';
import { vGoogleProfile } from '@convex-dev/auth/methods/google/server';
import { ConvexError, v } from 'convex/values';
import { MAX_NAME } from '../src/core/model/photos.ts';
import type { Id } from './_generated/dataModel.js';
import { internalMutation, type MutationCtx } from './_generated/server.js';
import { limiter } from './lib/core.ts';

/** Runs inside sign-up, so refusing here means no account is made. */
async function newUser(ctx: MutationCtx, more: { name?: string; google?: boolean; apple?: boolean } = {}): Promise<Id<'users'>> {
  if (process.env.SIGNUPS === 'closed') throw new ConvexError({ code: 'signups_closed' });
  if (!(await limiter.limit(ctx, 'signUp')).ok) throw new ConvexError({ code: 'signups_busy' });
  return ctx.db.insert('users', { rev: 0, bytes: 0, ...more });
}

/** A Google or Apple account seen for the first time: a new person, unless someone signed in is connecting it (see connect.ts). */
async function firstVisit(ctx: MutationCtx, method: 'google' | 'apple', name: string | undefined): Promise<Id<'users'>> {
  const connecting = await ctx.db.query('connections').withIndex('by_active', (q) => q.eq('active', true)).first();
  if (!connecting) return newUser(ctx, { [method]: true, name: name?.trim().slice(0, MAX_NAME) || undefined });
  await ctx.db.patch('users', connecting.owner, { [method]: true });
  return connecting.owner;
}

export const createUser = internalMutation({
  args: { method: v.object({ name: v.literal('usernamePassword'), profile: v.object({}) }) },
  returns: v.id('users'),
  handler: (ctx) => newUser(ctx),
});
export const createGoogleUser = internalMutation({
  args: { method: v.object({ name: v.literal('google'), profile: vGoogleProfile }) },
  returns: v.id('users'),
  handler: (ctx, { method }) => firstVisit(ctx, 'google', method.profile.name),
});
export const createAppleUser = internalMutation({
  args: { method: v.object({ name: v.literal('apple'), profile: vAppleProfile }) },
  returns: v.id('users'),
  handler: (ctx, { method }) => firstVisit(ctx, 'apple', method.profile.name),
});
