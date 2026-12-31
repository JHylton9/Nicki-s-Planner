import { ConvexError, v } from 'convex/values';
import { internalMutation } from './_generated/server.js';
import { limiter } from './lib/core.ts';

/** Runs inside sign-up, so refusing here means no account is made. */
export const createUser = internalMutation({
  args: { method: v.object({ name: v.literal('usernamePassword'), profile: v.object({}) }) },
  returns: v.id('users'),
  handler: async (ctx) => {
    if (process.env.SIGNUPS === 'closed') throw new ConvexError({ code: 'signups_closed' });
    if (!(await limiter.limit(ctx, 'signUp')).ok) throw new ConvexError({ code: 'signups_busy' });
    return ctx.db.insert('users', { rev: 0, bytes: 0 });
  },
});
