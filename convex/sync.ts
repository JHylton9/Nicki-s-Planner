import { ConvexError, v } from 'convex/values';
import { checkChange, type Change } from '../src/core/model/types.ts';
import { MAX_BATCH, type PushResult, type Row } from '../src/core/sync/sync.ts';
import { byteSize, same } from '../src/core/util/same.ts';
import { components } from './_generated/api.js';
import { mutation, query } from './_generated/server.js';
import { findUser, requireUser } from './lib/core.ts';

/** About 60,000 tasks. The free plan's whole database is ten times this. */
const MAX_ACCOUNT_BYTES = 50_000_000;
const PAGE = { numItems: 1000, cursor: null, maximumBytesRead: 4_000_000 };

/** Open planners subscribe to this. It changes only when there is something new to fetch. */
export const head = query({
  args: {},
  handler: async (ctx) => {
    const user = await findUser(ctx);
    if (!user) return null;
    const name = await ctx.runQuery(components.authUsername.public.getUsername, { userId: user._id });
    return { rev: user.rev, user: { id: user._id as string, name: name ?? '' }, recovery: !!user.recovery };
  },
});

/** Everything changed after revision `since`, oldest first, a page at a time. */
export const pull = query({
  args: { since: v.number() },
  handler: async (ctx, { since }) => {
    const user = await requireUser(ctx);
    const { page, isDone } = await ctx.db.query('items').withIndex('by_rev', (q) => q.eq('owner', user._id).gt('rev', since)).paginate(PAGE);
    // A new device has nothing to delete.
    const rows = page.filter((r) => since > 0 || r.data !== null).map((r) => ({ kind: r.kind, id: r.key, rev: r.rev, data: r.data }) as Row);
    return { userId: user._id as string, rev: isDone ? user.rev : page.at(-1)!.rev, more: !isDone, rows };
  },
});

/** Saves edits. One made on an older version than the saved one is refused and the saved one returned, so the person can choose. */
export const push = mutation({
  args: { changes: v.array(v.any()) },
  handler: async (ctx, { changes }): Promise<PushResult[]> => {
    const user = await requireUser(ctx);
    if (changes.length > MAX_BATCH) throw new ConvexError({ code: 'bad_request', problem: `at most ${MAX_BATCH} changes at once` });
    for (const c of changes) {
      const problem = checkChange(c) ?? (Number.isSafeInteger(c.base) && c.base >= 0 ? null : 'base must be a revision number');
      if (problem) throw new ConvexError({ code: 'bad_request', problem });
    }
    let { rev, bytes } = user;
    const results: PushResult[] = [];
    for (const { kind, id, data, base } of changes as Array<Change & { base: number }>) {
      const saved = await ctx.db.query('items').withIndex('by_key', (q) => q.eq('owner', user._id).eq('kind', kind).eq('key', id)).unique();
      if (saved && same(saved.data, data)) results.push({ kind, id, ok: true, rev: saved.rev });
      else if (saved && saved.rev > base) results.push({ kind, id, ok: false, rev: saved.rev, data: saved.data });
      else {
        const size = data ? byteSize(data) : 0;
        const row = { data, rev: ++rev, bytes: size };
        bytes += size - (saved?.bytes ?? 0);
        if (saved) await ctx.db.patch('items', saved._id, row);
        else await ctx.db.insert('items', { owner: user._id, kind, key: id, ...row });
        results.push({ kind, id, ok: true, rev });
      }
    }
    if (bytes > MAX_ACCOUNT_BYTES && bytes > user.bytes) throw new ConvexError({ code: 'storage_full' });
    if (rev !== user.rev) await ctx.db.patch('users', user._id, { rev, bytes });
    return results;
  },
});
