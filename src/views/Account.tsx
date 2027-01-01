import { useAuthActions } from '@convex-dev/auth/react';
import { useMutation } from 'convex/react';
import { LogOut, Smartphone } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { explain, PasswordField, RecoveryCode } from '../components/AccountFields.tsx';
import { BackgroundsCard, ProfileCard, SignInsCard } from '../components/ProfileCards.tsx';
import { Button, Card, Checkbox, Field, Input, Modal, Notice, PageHeader } from '../components/ui.tsx';
import { api } from '../data/api.ts';
import { plural } from '../lib/format.ts';
import { install, isApple, isInstalled, useInstall } from '../lib/install.ts';
import { forget, signOut, usePlanner } from '../state/planner.ts';
import { useProfile } from '../state/profile.ts';
import { setUi, toast } from '../state/ui.ts';

export default function Account() {
  const user = usePlanner((s) => s.user);
  const profile = useProfile((s) => s.profile);
  // Someone who came in through Google or Apple has no password to change or recover.
  const password = profile?.password ?? true;
  const { signOut: endSession } = useAuthActions();
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setBusy(true);
    const waiting = await signOut(endSession).finally(() => setBusy(false));
    if (waiting) {
      setUi({
        confirm: {
          title: 'Sign out and lose unsaved changes?', body: `${plural(waiting, 'change')} on this device could not be saved online yet. Signing out discards them.`,
          action: 'Sign out anyway', run: () => void signOut(endSession, true),
        },
      });
    }
  };
  return (
    <div className="page">
      <PageHeader title="Account" actions={<Button icon={<LogOut className="size-[18px]" />} busy={busy} onClick={() => void leave()}>Sign out</Button>}>Signed in as <strong className="font-medium break-words text-foreground">{profile?.name || user?.name}</strong>.</PageHeader>
      <BackgroundsCard />
      <div className="grid items-start gap-3 @3xl/main:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <ProfileCard />
          {password && <Recovery />}
          <OnYourPhone />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <SignInsCard />
          {password && <ChangePassword />}
          <DeleteAccount password={password} />
        </div>
      </div>
    </div>
  );
}

const useForm = (send: (form: FormData) => Promise<string | null>) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    setBusy(true);
    const p = await send(new FormData(el)).catch((cause: unknown) => explain({ error: 'OTHER_ERROR', cause }));
    setBusy(false);
    setProblem(p);
    if (!p) el.reset();
  };
  return { busy, problem: problem && <Notice tone="danger">{problem}</Notice>, onSubmit: (e: FormEvent<HTMLFormElement>) => void submit(e) };
};

function Recovery() {
  const { recovery, user } = usePlanner();
  const create = useMutation(api.account.createRecoveryCode);
  const [code, setCode] = useState<string | null>(null);
  const form = useForm(async (f) => {
    const r = await create(recovery ? { password: String(f.get('password')) } : {});
    if (r.code === null) return explain(r, 'password');
    setCode(r.code);
    return null;
  });
  return (
    <Card title="Recovery code">
      <form className="flex flex-col gap-4" onSubmit={form.onSubmit}>
        <p className="text-muted">{code ? 'Keep it somewhere private. It is shown once and works once, and any earlier code has stopped working.' : recovery ? 'You have one. If you lost it, make a new one and the old one stops working.' : 'You do not have one yet. It is the only way back in if you forget your password.'}</p>
        {form.problem}
        {code ? <RecoveryCode code={code} name={user?.name ?? ''} /> : (
          <>
            {recovery && <PasswordField name="password" label="Your password" />}
            <Button type="submit" className="self-start" variant={recovery ? 'secondary' : 'primary'} busy={form.busy}>{recovery ? 'Make a new code' : 'Get a recovery code'}</Button>
          </>
        )}
      </form>
    </Card>
  );
}

function ChangePassword() {
  const change = useMutation(api.auth.changePassword);
  const [others, setOthers] = useState(true);
  const form = useForm(async (f) => {
    const r = await change({ currentPassword: String(f.get('current')), newPassword: String(f.get('new')), signOutOtherSessions: others });
    if (!r.success) return explain(r.userError, 'password');
    toast({ text: 'Password changed' });
    return null;
  });
  return (
    <Card title="Change password">
      <form className="flex flex-col gap-4" onSubmit={form.onSubmit}>
        <input type="text" hidden readOnly autoComplete="username" value={usePlanner((s) => s.user?.name ?? '')} />
        {form.problem}
        <PasswordField name="current" label="Current password" />
        <PasswordField name="new" label="New password" fresh />
        <Checkbox checked={others} onChange={setOthers} label="Sign out my other devices" />
        <Button type="submit" className="self-start" busy={form.busy}>Change password</Button>
      </form>
    </Card>
  );
}

function OnYourPhone() {
  const offer = useInstall();
  if (isInstalled()) return null;
  return (
    <Card title="Keep it on your phone">
      <p className="text-muted">
        {offer ? 'Install Plot to open it like any other app, even without a connection.'
          : isApple ? 'In Safari, tap Share, then Add to Home Screen. It opens like any other app, even without a connection.'
            : 'On your phone, open this site and choose Add to Home Screen in the browser’s menu. It opens like any other app, even without a connection.'}
      </p>
      {offer && <Button className="mt-4" icon={<Smartphone className="size-[18px]" />} onClick={install}>Install</Button>}
    </Card>
  );
}

function DeleteAccount({ password }: { password: boolean }) {
  const { signOut: endSession } = useAuthActions();
  const remove = useMutation(api.account.deleteAccount);
  const [open, setOpen] = useState(false);
  const form = useForm(async (f) => {
    const r = await remove(password ? { password: String(f.get('password')) } : {});
    if (!r.success) return explain(r, 'password');
    await endSession();
    await forget();
    return null;
  });
  return (
    <Card title="Delete account">
      <p className="text-muted">This removes your account and every plan in it, on every device. It cannot be undone, so save a backup first if you might want one.</p>
      <Button className="mt-4" onClick={() => setOpen(true)}>Delete my account</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Delete your account for good?" footer={<><Button onClick={() => setOpen(false)}>Keep my account</Button><Button type="submit" form="delete-account" variant="danger" busy={form.busy}>Delete everything</Button></>}>
        <form id="delete-account" className="flex flex-col gap-4" onSubmit={form.onSubmit}>
          <p>Every area, project, task and calendar in it will be erased.</p>
          {form.problem}
          {password ? <PasswordField name="password" label="Your password" /> : <Field label="Type delete to confirm"><Input required pattern="\s*[Dd][Ee][Ll][Ee][Tt][Ee]\s*" title="Type the word delete" autoComplete="off" autoCapitalize="none" /></Field>}
        </form>
      </Modal>
    </Card>
  );
}
