import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  /** One planner each. Names and passwords are kept by the auth components, not here. */
  users: defineTable({
    /** Goes up by one with every saved change. */
    rev: v.number(),
    /** Size of everything saved, to keep one account from filling the database. */
    bytes: v.number(),
    /** SHA-256 of the recovery code. The code itself is shown once and never stored. */
    recovery: v.optional(v.string()),
    /** Shown instead of the username. */
    name: v.optional(v.string()),
    /** Which background to show. Missing means a new one each day. See profile.ts. */
    background: v.optional(v.string()),
    /** Whether these can be used to sign in. The auth components hold the accounts themselves. */
    google: v.optional(v.boolean()),
    apple: v.optional(v.boolean()),
  }),
  photos: defineTable({
    owner: v.id('users'),
    kind: v.union(v.literal('avatar'), v.literal('background')),
    file: v.id('_storage'),
    bytes: v.number(),
    /** How much to darken it so white text can be read, from 0 to 1. */
    dim: v.number(),
  })
    .index('by_owner', ['owner', 'kind'])
    .index('by_file', ['file']),
  /** Someone signed in who has gone to Google or Apple to connect it. See connect.ts. */
  connections: defineTable({ owner: v.id('users'), stateHash: v.string(), expiresAt: v.number(), active: v.boolean() })
    .index('by_state', ['stateHash'])
    .index('by_owner', ['owner'])
    .index('by_active', ['active']),
  /** Every area, project, task, calendar and event, checked against src/core/model/types.ts before saving. */
  items: defineTable({
    owner: v.id('users'),
    kind: v.string(),
    key: v.string(),
    /** null marks a deletion, so other devices learn about it. */
    data: v.any(),
    rev: v.number(),
    bytes: v.number(),
  })
    .index('by_key', ['owner', 'kind', 'key'])
    .index('by_rev', ['owner', 'rev']),
});
