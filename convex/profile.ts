import { ConvexError, v } from 'convex/values';
import { MAX_NAME, PHOTO_LIMITS, PHOTO_TYPES } from '../src/core/model/photos.ts';
import { internal } from './_generated/api.js';
import type { Doc, Id } from './_generated/dataModel.js';
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from './_generated/server.js';
import { findUser, limiter, requireUser, usernameOf } from './lib/core.ts';

const bad = (problem: string) => new ConvexError({ code: 'bad_request', problem });
const photosOf = (ctx: QueryCtx | MutationCtx, owner: Id<'users'>, kind: Doc<'photos'>['kind']) =>
  ctx.db.query('photos').withIndex('by_owner', (q) => q.eq('owner', owner).eq('kind', kind)).collect();
async function erase(ctx: MutationCtx, photo: Doc<'photos'>) {
  await ctx.storage.delete(photo.file);
  await ctx.db.delete('photos', photo._id);
}
export async function erasePhotos(ctx: MutationCtx, owner: Id<'users'>) {
  for (const kind of ['avatar', 'background'] as const) for (const p of await photosOf(ctx, owner, kind)) await erase(ctx, p);
}

export const get = query({
  args: {},
  handler: async (ctx) => {
    const user = await findUser(ctx);
    if (!user) return null;
    const show = async (p: Doc<'photos'>) => ({ id: p._id as string, url: (await ctx.storage.getUrl(p.file)) ?? '', dim: p.dim });
    const username = await usernameOf(ctx, user._id);
    const [avatar] = await photosOf(ctx, user._id, 'avatar');
    return {
      name: user.name ?? username ?? '', username, password: !!username, google: !!user.google, apple: !!user.apple,
      avatar: avatar ? await show(avatar) : null,
      background: user.background ?? 'daily',
      photos: await Promise.all((await photosOf(ctx, user._id, 'background')).map(show)),
    };
  },
});

export const setName = mutation({
  args: { name: v.string() },
  returns: v.null(),
  handler: async (ctx, { name }) => {
    const user = await requireUser(ctx);
    if (name.trim().length > MAX_NAME) throw bad(`a name has at most ${MAX_NAME} characters`);
    await ctx.db.patch('users', user._id, { name: name.trim() || undefined });
    return null;
  },
});

/** `daily` (a new one each day), `mine` (the person's own, a new one each day), `site:<name>` or `photo:<id>`. */
export const setBackground = mutation({
  args: { choice: v.string() },
  returns: v.null(),
  handler: async (ctx, { choice }) => {
    const user = await requireUser(ctx);
    if (choice.startsWith('photo:')) {
      const id = ctx.db.normalizeId('photos', choice.slice(6));
      const photo = id && (await ctx.db.get('photos', id));
      if (photo?.owner !== user._id || photo.kind !== 'background') throw bad('no such photo');
    } else if (!/^(daily|mine|site:[a-z-]{1,40})$/.test(choice)) throw bad('no such background');
    await ctx.db.patch('users', user._id, { background: choice === 'daily' ? undefined : choice });
    return null;
  },
});

export const uploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    if (process.env.UPLOADS === 'closed') throw new ConvexError({ code: 'uploads_closed' });
    if (!(await limiter.limit(ctx, 'upload', { key: user._id })).ok) throw new ConvexError({ code: 'uploads_busy' });
    return ctx.storage.generateUploadUrl();
  },
});

/** Puts an uploaded file to use. A refusal is an answer, not an error, because an error would undo removing the file. */
export const addPhoto = mutation({
  args: { kind: v.union(v.literal('avatar'), v.literal('background')), file: v.id('_storage'), dim: v.number() },
  handler: async (ctx, { kind, file, dim }): Promise<{ id: string } | { id: null; problem: 'refused' | 'too_many' }> => {
    const user = await requireUser(ctx);
    const about = await ctx.db.system.get('_storage', file);
    const taken = await ctx.db.query('photos').withIndex('by_file', (q) => q.eq('file', file)).first();
    if (!about || taken) return { id: null, problem: 'refused' };
    const limit = PHOTO_LIMITS[kind];
    const mine = await photosOf(ctx, user._id, kind);
    const problem = about.size > limit.bytes || !PHOTO_TYPES.includes(about.contentType ?? '') ? 'refused' : kind === 'background' && mine.length >= limit.count ? 'too_many' : null;
    if (problem) {
      await ctx.storage.delete(file);
      return { id: null, problem };
    }
    if (kind === 'avatar') for (const old of mine) await erase(ctx, old);
    return { id: await ctx.db.insert('photos', { owner: user._id, kind, file, bytes: about.size, dim: Math.min(1, Math.max(0, dim || 0)) }) };
  },
});

export const removePhoto = mutation({
  args: { id: v.id('photos') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const user = await requireUser(ctx);
    const photo = await ctx.db.get('photos', id);
    if (photo?.owner !== user._id) throw bad('no such photo');
    await erase(ctx, photo);
    const noneLeft = user.background === 'mine' && !(await photosOf(ctx, user._id, 'background')).length;
    if (user.background === `photo:${id}` || noneLeft) await ctx.db.patch('users', user._id, { background: undefined });
    return null;
  },
});

/** Clears files that were uploaded but never put to use. Runs daily (crons.ts). */
export const sweep = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { cursor }): Promise<null> => {
    const { page, isDone, continueCursor } = await ctx.db.system.query('_storage').paginate({ numItems: 200, cursor: cursor ?? null });
    for (const f of page) {
      if (f._creationTime > Date.now() - 86_400_000) continue;
      if (!(await ctx.db.query('photos').withIndex('by_file', (q) => q.eq('file', f._id)).first())) await ctx.storage.delete(f._id);
    }
    if (!isDone) await ctx.scheduler.runAfter(0, internal.profile.sweep, { cursor: continueCursor });
    return null;
  },
});
