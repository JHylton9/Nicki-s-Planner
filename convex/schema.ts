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
  }),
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
