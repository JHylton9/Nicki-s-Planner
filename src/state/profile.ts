import { create } from 'zustand';
import type { PhotoKind } from '../core/model/photos.ts';
import { api, convex, sendPhoto, watchProfile, type Profile } from '../data/api.ts';
import { preparePhoto } from '../lib/photo.ts';

const KEY = 'planner.profile';
const read = (): Profile | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Profile | null;
  } catch {
    return null;
  }
};
/** The last known profile is kept on this device, so the right picture shows at once and without a connection. */
export const useProfile = create<{ profile: Profile | null }>(() => ({ profile: read() }));

const show = (profile: Profile | null) => {
  useProfile.setState({ profile });
  try {
    if (profile) localStorage.setItem(KEY, JSON.stringify(profile));
    else localStorage.removeItem(KEY);
  } catch {
    // Only the copy for next time is lost.
  }
};
export const followProfile = () => watchProfile(show);
export const forgetProfile = () => show(null);

/** Shows the choice at once, and puts the old one back if it could not be saved. */
export async function chooseBackground(background: string) {
  const before = useProfile.getState().profile;
  if (!before) return;
  useProfile.setState({ profile: { ...before, background } });
  await convex!.mutation(api.profile.setBackground, { choice: background }).catch((e: unknown) => {
    useProfile.setState({ profile: before });
    throw e;
  });
}
/** Shrinks and uploads a picture. Fails with the server's reason, or `unreadable`. */
export async function addPhoto(kind: PhotoKind, file: File): Promise<string> {
  const { photo, dim } = await preparePhoto(kind, file);
  const r = await sendPhoto(kind, photo, dim);
  if (r.id === null) throw new Error(r.problem);
  return r.id;
}
