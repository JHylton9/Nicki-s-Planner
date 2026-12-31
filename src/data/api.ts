import { ConvexReactClient } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { ConvexError } from 'convex/values';
import { api } from '../../convex/_generated/api.js';
import type { Pending } from '../core/sync/sync.ts';

export { api };
export type Head = NonNullable<FunctionReturnType<typeof api.sync.head>>;
export type User = Head['user'];

/** Null when the site was built without a database address, as test copies on Vercel are. */
const url = import.meta.env.VITE_CONVEX_URL as string | undefined;
export const convex = url ? new ConvexReactClient(url) : null;

export const pull = (since: number) => convex!.query(api.sync.pull, { since });
export const push = (batch: Pending[]) => convex!.mutation(api.sync.push, { changes: batch.map(({ kind, id, data, base }) => ({ kind, id, data, base })) });

/** Calls back at once and then whenever anything is saved from any device. */
export function watchHead(onHead: (head: Head) => void): () => void {
  const watch = convex!.watchQuery(api.sync.head, {});
  const read = () => {
    const head = watch.localQueryResult();
    if (head) onHead(head);
  };
  const stop = watch.onUpdate(read);
  read();
  return stop;
}
export function watchConnection(onChange: (connected: boolean) => void): () => void {
  return convex!.subscribeToConnectionState((s) => onChange(s.isWebSocketConnected));
}

/** The reason our own server code gave for refusing, if that is what this is. */
export const errorCode = (e: unknown): string | null => (e instanceof ConvexError ? ((e.data as { code?: string }).code ?? null) : null);
