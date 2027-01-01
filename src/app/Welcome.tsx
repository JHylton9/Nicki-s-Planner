import { useOauth } from '@convex-dev/auth/methods/oauth/react';
import { useSignInWithUsernamePassword, useSignUpWithUsernamePassword } from '@convex-dev/auth/methods/username-password/react';
import { useConvexAuth } from 'convex/react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { explain, PasswordField, RecoveryCode } from '../components/AccountFields.tsx';
import { Artwork, DEFAULT_PICTURE } from '../components/Artwork.tsx';
import { Toasts } from '../components/Dialogs.tsx';
import { Logo } from '../components/Logo.tsx';
import { ProviderButtons, useMethods, useProvider } from '../components/Providers.tsx';
import { Button, Field, Input, Notice, Spinner } from '../components/ui.tsx';
import { api, convex } from '../data/api.ts';
import { usePlanner } from '../state/planner.ts';
import { setUi, useUi } from '../state/ui.ts';

/** The default picture, the name, and one glass card. */
export const Cover = ({ children }: { children: ReactNode }) => (
  <Artwork as="main" tall show={DEFAULT_PICTURE} className="flex min-h-dvh flex-col justify-between gap-10 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-10">
    <h1 className="display"><Logo large /></h1>
    <div className="glass-ink flex w-full max-w-md flex-col gap-5 rounded-xl p-5 sm:p-7">{children}</div>
  </Artwork>
);

type Mode = 'in' | 'up' | 'forgot';
const TITLES: Record<Mode, string> = { in: 'Sign in', up: 'Create your account', forgot: 'Choose a new password' };

export function Welcome() {
  const status = usePlanner((s) => s.status);
  const online = usePlanner((s) => s.online);
  const welcome = useUi((s) => s.welcome);
  const { isAuthenticated } = useConvexAuth();
  const { signIn } = useSignInWithUsernamePassword(api.auth);
  const { signUp } = useSignUpWithUsernamePassword(api.auth);
  const methods = useMethods();
  const provider = useProvider();
  const { flowError } = useOauth();
  const [mode, setMode] = useState<Mode>('in');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // A new account's first recovery code, once the server has accepted the session.
  useEffect(() => {
    if (welcome !== 'busy' || !isAuthenticated || mode !== 'up') return;
    convex!.mutation(api.account.createRecoveryCode, {}).then((r) => setUi({ welcome: r.code ? { code: r.code } : null }), () => setUi({ welcome: null }));
  }, [welcome, isAuthenticated, mode]);

  const go = (to: Mode) => {
    setMode(to);
    setProblem(null);
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get('password'));
    const name = username.trim();
    setBusy(true);
    setProblem(null);
    try {
      if (mode === 'up') {
        setUi({ welcome: 'busy' });
        const r = await signUp({ username: name, password });
        if (r.status !== 'complete') {
          setUi({ welcome: null });
          setProblem(explain(r.userError));
        }
      } else if (mode === 'in') {
        const r = await signIn({ username: name, password });
        if (r.status !== 'complete') setProblem(explain(r.userError, 'sign-in'));
      } else {
        const r = await convex!.mutation(api.account.recover, { username: name, code: String(form.get('code')), newPassword: password });
        if (r.status !== 'complete') setProblem(explain(r.userError));
        else {
          setUi({ welcome: { code: r.code } });
          const back = await signIn({ username: name, password });
          if (back.status !== 'complete') {
            setMode('in');
            setProblem(`Your password is changed. ${explain(back.userError, 'sign-in')}`);
          }
        }
      }
    } catch (cause) {
      setProblem(explain({ error: 'OTHER_ERROR', cause }));
    } finally {
      setBusy(false);
    }
  };

  // What the person just did here matters more than how they came back from Google or Apple.
  const shown = problem ?? provider.problem ?? (flowError && explain(flowError));

  if (welcome && welcome !== 'busy') {
    return (
      <Cover>
        <div>
          <h2 className="title">Keep this recovery code</h2>
          <p className="mt-2 text-muted">It is the only way back in if you forget your password. It is shown once and works once.</p>
        </div>
        <RecoveryCode code={welcome.code} name={username.trim()} />
        <Button variant="primary" className="h-13!" onClick={() => setUi({ welcome: null })}>I have saved it</Button>
        <Toasts />
      </Cover>
    );
  }
  if (welcome === 'busy' && isAuthenticated) return <Cover><Spinner label="Setting up your planner…" /></Cover>;
  if (status === 'unreachable') {
    return (
      <Cover>
        <Notice tone="danger" title="Plot could not be reached">
          <p>Check your connection. Your saved plans are safe.</p>
          <Button size="sm" className="mt-3" onClick={() => location.reload()}>Try again</Button>
        </Notice>
      </Cover>
    );
  }
  return (
    <Cover>
      <form key={mode} className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
        <h2 className="title">{TITLES[mode]}</h2>
        {!online && <Notice tone="warning">You are offline. Connect to the internet to sign in.</Notice>}
        {shown && <Notice tone="danger">{shown}</Notice>}
        <Field label="Username">
          <Input required name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={100} className="h-12!" value={username} onChange={(e) => setUsername(e.target.value)} />
        </Field>
        {mode === 'forgot' && (
          <Field label="Recovery code">
            <Input required name="code" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="XXXXX-XXXXX-XXXXX-XXXXX" className="h-12!" />
          </Field>
        )}
        <PasswordField name="password" label={mode === 'forgot' ? 'New password' : 'Password'} fresh={mode !== 'in'} />
        <Button type="submit" variant="primary" busy={busy} className="mt-1 h-13!">{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Change password'}</Button>
      </form>
      {mode !== 'forgot' && <ProviderButtons methods={methods} {...provider} />}
      <div className="-mx-2 -mb-2 flex flex-wrap items-center justify-between gap-x-2">
        {mode === 'in' ? <Switch onClick={() => go('up')}>Create an account</Switch> : <Switch onClick={() => go('in')}>Sign in instead</Switch>}
        {mode === 'in' && <Switch onClick={() => go('forgot')}>Forgot your password?</Switch>}
      </div>
    </Cover>
  );
}

const Switch = ({ children, onClick }: { children: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="h-11 rounded-md px-2 text-sm font-medium underline decoration-current/40 underline-offset-4 transition-colors hover:bg-tint">{children}</button>
);
