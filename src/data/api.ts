import { ConvexReactClient } from 'convex/react';
import type { FunctionReference, FunctionReturnType } from 'convex/server';
import { ConvexError } from 'convex/values';
import { api } from '../../convex/_generated/api.js';
import type { PhotoKind } from '../core/model/photos.ts';
import type { Pending } from '../core/sync/sync.ts';

export { api };
export type Head = NonNullable<FunctionReturnType<typeof api.sync.head>>;
export type User = Head['user'];
export type Profile = NonNullable<FunctionReturnType<typeof api.profile.get>>;

/** Null when the site was built without a database address, as test copies on Vercel are. */
const url = import.meta.env.VITE_CONVEX_URL as string | undefined;
export const convex = url ? new ConvexReactClient(url) : null;

export const pull = (since: number) => convex!.query(api.sync.pull, { since });
export const push = (batch: Pending[]) => convex!.mutation(api.sync.push, { changes: batch.map(({ kind, id, data, base }) => ({ kind, id, data, base })) });

/** Calls back at once and then whenever anything is saved from any device. */
export const watchHead = (onHead: (head: Head) => void) => follow<Head>(api.sync.head, onHead);
export const watchProfile = (onProfile: (profile: Profile) => void) => follow<Profile>(api.profile.get, onProfile);
function follow<T>(query: FunctionReference<'query', 'public', Record<string, never>, T | null>, onValue: (value: T) => void): () => void {
  const watch = convex!.watchQuery(query, {});
  const read = () => {
    const value = watch.localQueryResult();
    if (value) onValue(value);
  };
  const stop = watch.onUpdate(read);
  read();
  return stop;
}

/** Sends a picture to file storage, then asks the server to put it to use. */
export async function sendPhoto(kind: PhotoKind, photo: Blob, dim: number) {
  const sent = await fetch(await convex!.mutation(api.profile.uploadUrl, {}), { method: 'POST', headers: { 'Content-Type': photo.type }, body: photo });
  if (!sent.ok) throw new Error(`Upload failed (${sent.status})`);
  const { storageId } = (await sent.json()) as { storageId: Parameters<typeof add>[0]['file'] };
  return add({ kind, file: storageId, dim });
}
const add = (args: (typeof api.profile.addPhoto)['_args']) => convex!.mutation(api.profile.addPhoto, args);
export function watchConnection(onChange: (connected: boolean) => void): () => void {
  return convex!.subscribeToConnectionState((s) => onChange(s.isWebSocketConnected));
}

/** The reason our own server code gave for refusing, if that is what this is. */
export const errorCode = (e: unknown): string | null => (e instanceof ConvexError ? ((e.data as { code?: string }).code ?? null) : null);
