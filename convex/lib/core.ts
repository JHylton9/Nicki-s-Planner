import { getAuthUserId, setupConvexAuth } from '@convex-dev/auth/server';
import { HOUR, MINUTE, RateLimiter } from '@convex-dev/rate-limiter';
import { ConvexError } from 'convex/values';
import { components } from '../_generated/api.js';
import type { Doc } from '../_generated/dataModel.js';
import type { MutationCtx, QueryCtx } from '../_generated/server.js';

const DAY = 86_400;
export const core = setupConvexAuth({
  component: components.auth,
  // Every request also checks that the session still exists, so signing out elsewhere works at once whatever this is.
  accessTokenTtlSeconds: 3600,
  refreshInactivityTimeoutSeconds: 60 * DAY,
  sessionMaxLifetimeSeconds: 180 * DAY,
});

export const limiter = new RateLimiter(components.rateLimiter, {
  signUp: { kind: 'token bucket', rate: 20, period: HOUR, capacity: 40 },
  /** Per username, on top of the code itself being too long to guess. */
  recover: { kind: 'token bucket', rate: 1, period: MINUTE, capacity: 5 },
  /** Per person. */
  upload: { kind: 'token bucket', rate: 30, period: HOUR, capacity: 30 },
});

/** The signed-in person, always from the session and never from what the browser sent. */
export async function findUser(ctx: QueryCtx | MutationCtx): Promise<Doc<'users'> | null> {
  const id = await getAuthUserId(ctx);
  return id && ctx.db.get('users', id);
}
export async function requireUser(ctx: QueryCtx | MutationCtx): Promise<Doc<'users'>> {
  const user = await findUser(ctx);
  if (!user) throw new ConvexError({ code: 'signed_out' });
  return user;
}
/** Null for someone who only uses Google or Apple. Having one means having a password. */
export const usernameOf = (ctx: QueryCtx | MutationCtx, userId: string): Promise<string | null> => ctx.runQuery(components.authUsername.public.getUsername, { userId });

export const sha256 = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
