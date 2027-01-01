import { useMutation } from 'convex/react';
import { useOauth } from '@convex-dev/auth/methods/oauth/react';
import { Check, ImagePlus, X } from 'lucide-react';
import { useRef, useState, type FormEvent, type ImgHTMLAttributes, type ReactNode } from 'react';
import { BACKGROUNDS } from '../config/backgrounds.ts';
import { addDays } from '../core/dates/dates.ts';
import { MAX_NAME, PHOTO_LIMITS, PHOTO_TYPES, type PhotoKind } from '../core/model/photos.ts';
import { ofTheDay } from '../core/plan/background.ts';
import { api } from '../data/api.ts';
import { cx } from '../lib/format.ts';
import { previewOf } from '../lib/pictures.ts';
import { useToday } from '../lib/today.ts';
import { addPhoto, chooseBackground, useProfile } from '../state/profile.ts';
import { setUi, toast } from '../state/ui.ts';
import { explain } from './AccountFields.tsx';
import { Avatar } from './Avatar.tsx';
import { METHOD_NAMES, MethodMark, useMethods, useProvider, type Method } from './Providers.tsx';
import { Button, Card, Field, Input, Notice } from './ui.tsx';

const failed = (cause: unknown) => toast({ text: explain({ error: 'OTHER_ERROR', cause }), tone: 'danger' });

/** Asks for pictures and uploads them. The ones that worked are kept even if a later one fails. */
function usePhotoPicker(kind: PhotoKind, onAdded?: (ids: string[]) => void) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const send = async (files: File[]) => {
    const ids: string[] = [];
    setBusy(true);
    try {
      for (const f of files) ids.push(await addPhoto(kind, f));
    } catch (e) {
      failed(e);
    }
    setBusy(false);
    if (ids.length) onAdded?.(ids);
  };
  return {
    busy,
    open: () => input.current?.click(),
    input: (
      <input
        ref={input} type="file" hidden accept={PHOTO_TYPES.join()} multiple={kind === 'background'} data-testid={`${kind}-file`}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void send(files);
        }}
      />
    ),
  };
}

export function ProfileCard() {
  const profile = useProfile((s) => s.profile);
  const setName = useMutation(api.profile.setName);
  const remove = useMutation(api.profile.removePhoto);
  const photo = usePhotoPicker('avatar', () => toast({ text: 'Profile photo saved' }));
  const [busy, setBusy] = useState(false);
  if (!profile) return null;
  const { avatar } = profile;
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setName({ name: String(new FormData(e.currentTarget).get('name')) }).then(() => toast({ text: 'Name saved' }), failed).finally(() => setBusy(false));
  };
  return (
    <Card title="Profile">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar className="size-20 text-3xl" />
        <div className="flex flex-wrap gap-2">
          {photo.input}
          <Button busy={photo.busy} onClick={photo.open}>{avatar ? 'Change photo' : 'Add a photo'}</Button>
          {avatar && <Button variant="ghost" onClick={() => void remove({ id: avatar.id as Parameters<typeof remove>[0]['id'] }).catch(failed)}>Remove</Button>}
        </div>
      </div>
      <form className="mt-5 flex items-end gap-2" onSubmit={save}>
        <Field label="Name" className="min-w-0 flex-1"><Input key={profile.name} name="name" defaultValue={profile.name} maxLength={MAX_NAME} autoComplete="name" /></Field>
        <Button type="submit" busy={busy}>Save</Button>
      </form>
      {profile.username && <p className="mt-3 text-sm break-words text-muted">You sign in as <strong className="font-medium text-foreground">{profile.username}</strong>. Changing your name does not change that.</p>}
    </Card>
  );
}

export function BackgroundsCard() {
  const profile = useProfile((s) => s.profile);
  const today = useToday();
  const nextThree = [0, 1, 2].map((n) => addDays(today, n));
  const remove = useMutation(api.profile.removePhoto);
  const photo = usePhotoPicker('background', (ids) => {
    // Someone who already sees all their photos in turn keeps doing so.
    if (useProfile.getState().profile?.background !== 'mine') void chooseBackground(ids.length > 1 ? 'mine' : `photo:${ids[0]}`).catch(failed);
  });
  if (!profile) return null;
  const { photos, background } = profile;
  const max = PHOTO_LIMITS.background.count;
  const option = (choice: string, label: string, pictures: Preview[], onRemove?: () => void) => (
    <Tile key={choice} label={label} pictures={pictures} on={background === choice} onPick={() => void chooseBackground(choice).catch(failed)} onRemove={onRemove} />
  );
  const askRemove = (id: string) =>
    setUi({ confirm: { title: 'Remove this photo?', body: 'It is deleted from your account on every device.', action: 'Remove photo', run: () => void remove({ id: id as Parameters<typeof remove>[0]['id'] }).catch(failed) } });
  return (
    <Card title="Background" id="background">
      <p className="mb-5 max-w-prose text-muted">Shown at the top of Today. Keep one you like, or let it change every day.</p>
      <div role="group" aria-label="Background" className="grid grid-cols-2 gap-x-3 gap-y-4 @2xl/main:grid-cols-3 @5xl/main:grid-cols-4">
        {option('daily', 'New every day', nextThree.map((d) => previewOf(ofTheDay(BACKGROUNDS, d).id)))}
        {photos.length > 1 && option('mine', 'My photos, one a day', nextThree.slice(0, photos.length).map((d) => ({ src: ofTheDay(photos, d).url })))}
        {photos.map((p, i) => option(`photo:${p.id}`, `My photo ${i + 1}`, [{ src: p.url }], () => askRemove(p.id)))}
        {BACKGROUNDS.map((b) => option(`site:${b.id}`, b.name, [previewOf(b.id)]))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        {photo.input}
        <Button icon={<ImagePlus className="size-[18px]" />} busy={photo.busy} disabled={photos.length >= max} onClick={photo.open}>Add your own photos</Button>
        <p className="text-sm text-muted">{photos.length} of {max} used. Photos are made smaller first, which also removes where they were taken.</p>
      </div>
    </Card>
  );
}

type Preview = Pick<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'sizes'>;
/** Several pictures are shown side by side. */
function Tile({ label, pictures, on, onPick, onRemove }: { label: string; pictures: Preview[]; on: boolean; onPick: () => void; onRemove?: () => void }) {
  return (
    <div className="relative">
      <button type="button" aria-pressed={on} onClick={onPick} className="group block w-full rounded-lg text-left">
        <span className={cx('relative flex aspect-[3/2] gap-0.5 overflow-hidden rounded-lg bg-tint-strong', on && 'outline-3 outline-offset-3 outline-accent')}>
          {pictures.map((p) => <img key={p.src} {...p} alt="" loading="lazy" decoding="async" className="h-full min-w-0 flex-1 object-cover transition-transform duration-300 group-hover:scale-[1.03]" />)}
          {on && <span className="absolute bottom-2 left-2 grid size-7 place-items-center rounded-full bg-accent text-accent-foreground"><Check className="size-4" aria-hidden /></span>}
        </span>
        <span className="mt-2.5 block text-sm font-medium">{label}</span>
      </button>
      {onRemove && <button type="button" aria-label={`Remove ${label}`} onClick={onRemove} className="glass-smoke on-art absolute top-1.5 right-1.5 grid size-9 place-items-center rounded-full pointer-coarse:size-11"><X className="size-4" aria-hidden /></button>}
    </div>
  );
}

export function SignInsCard() {
  const profile = useProfile((s) => s.profile);
  const offered = useMethods();
  const disconnect = useMutation(api.connect.disconnect);
  const provider = useProvider(true);
  const { flowError } = useOauth();
  const problem = provider.problem ?? (flowError && explain(flowError));
  const methods = (['google', 'apple'] as const).filter((m) => offered.includes(m) || profile?.[m]);
  if (!profile || !methods.length) return null;
  const ask = (m: Method) =>
    setUi({ confirm: { title: `Stop signing in with ${METHOD_NAMES[m]}?`, body: 'Your plans stay as they are. You can connect it again later.', action: 'Disconnect', run: () => void disconnect({ method: m }).catch(failed) } });
  return (
    <Card title="Ways to sign in">
      <div className="flex flex-col gap-4">
        {problem && <Notice tone="danger">{problem}</Notice>}
        <ul className="flex flex-col gap-1">
          {profile.username && <Way label="Username and password" detail={profile.username} />}
          {methods.map((m) => (
            <Way key={m} mark={<MethodMark method={m} />} label={METHOD_NAMES[m]} detail={profile[m] ? 'Connected' : 'Not connected'}>
              {profile[m] ? <Button size="sm" onClick={() => ask(m)}>Disconnect<span className="sr-only"> {METHOD_NAMES[m]}</span></Button> : <Button size="sm" busy={provider.busy === m} disabled={!!provider.busy} onClick={() => void provider.go(m)}>Connect<span className="sr-only"> {METHOD_NAMES[m]}</span></Button>}
            </Way>
          ))}
        </ul>
      </div>
    </Card>
  );
}
const Way = ({ mark, label, detail, children }: { mark?: ReactNode; label: string; detail: string; children?: ReactNode }) => (
  <li className="flex min-h-13 items-center gap-3">
    {mark}
    <div className="min-w-0 flex-1"><div className="font-medium">{label}</div><div className="truncate text-sm text-muted">{detail}</div></div>
    {children}
  </li>
);
