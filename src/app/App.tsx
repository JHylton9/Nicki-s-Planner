import { BrowserRouter } from 'react-router';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import { Button, Notice, Spinner } from '../components/ui.tsx';
import { refresh, usePlanner } from '../state/planner.ts';
import { Shell } from './Shell.tsx';

export function App() {
  const status = usePlanner((s) => s.status);
  return (
    <ErrorBoundary>
      {status === 'loading' && <Spinner className="p-6" label="Opening your planner…" />}
      {status === 'ready' && (
        <BrowserRouter>
          <Shell />
        </BrowserRouter>
      )}
      {(status === 'signedOut' || status === 'unconfigured' || status === 'unreachable') && <SignIn />}
    </ErrorBoundary>
  );
}

const PROBLEMS: Record<string, { title: string; body: string }> = {
  denied: { title: 'This account is not on the list', body: 'Ask the planner’s owner to add your email, and check that your Vercel account’s email is verified.' },
  failed: { title: 'Sign-in did not finish', body: 'Nothing was changed. Please try again.' },
};

function SignIn() {
  const { status, missing } = usePlanner();
  const problem = PROBLEMS[new URLSearchParams(location.search).get('signin') ?? ''];
  return (
    <main className="artwork on-art flex min-h-dvh flex-col justify-between gap-10 p-5 sm:p-10">
      <h1 className="display max-w-[7ch]">Nicki’s Planner</h1>
      <div className="glass-ink flex w-full max-w-md flex-col gap-5 rounded-xl p-6 sm:p-7">
        {status === 'unconfigured' && (
          <Notice tone="warning" title="Setup is not finished">
            These settings still need values in Vercel: <strong>{missing.join(', ')}</strong>. The README explains each one.
          </Notice>
        )}
        {status === 'unreachable' && (
          <Notice tone="danger" title="The planner could not be reached">
            <p>Check your connection. Your saved plans are safe.</p>
            <Button size="sm" className="mt-3" onClick={() => void refresh()}>Try again</Button>
          </Notice>
        )}
        {status === 'signedOut' && (
          <>
            {problem && <Notice tone="warning" title={problem.title}>{problem.body}</Notice>}
            <p className="text-lg">Projects, tasks and calendars in one place.</p>
            <a href="/api/auth/login" className="inline-flex h-14 items-center justify-center gap-2.5 rounded-md bg-accent font-medium text-accent-foreground transition hover:opacity-85 active:scale-[0.98]">
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden><path fill="currentColor" d="M12 2 24 22H0z" /></svg>
              Sign in with Vercel
            </a>
          </>
        )}
      </div>
    </main>
  );
}
