import { ConvexAuthProvider } from '@convex-dev/auth/react';
import { useConvexAuth } from 'convex/react';
import { useEffect } from 'react';
import { BrowserRouter } from 'react-router';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import { Notice, Spinner } from '../components/ui.tsx';
import { api, convex } from '../data/api.ts';
import { sessionEnded, startSync, usePlanner, watchNetwork } from '../state/planner.ts';
import { followProfile } from '../state/profile.ts';
import { useUi } from '../state/ui.ts';
import { Shell } from './Shell.tsx';
import { Cover, Welcome } from './Welcome.tsx';

export function App() {
  // A copy built without a database address, such as a test copy. README, Hosting, has the setup.
  if (!convex) {
    return (
      <Cover>
        <Notice tone="warning" title="Plot is not available here">Please open it from its usual address.</Notice>
      </Cover>
    );
  }
  return (
    <ErrorBoundary>
      <ConvexAuthProvider client={convex} api={api.auth}>
        <Session />
        <Screen />
      </ConvexAuthProvider>
    </ErrorBoundary>
  );
}

/** Follows whether someone is signed in. While offline that stays undecided, so the device's copy remains usable. */
function Session() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  useEffect(watchNetwork, []);
  useEffect(() => {
    if (isAuthenticated) {
      const stops = [startSync(), followProfile()];
      return () => stops.forEach((stop) => stop());
    }
    if (!isLoading) sessionEnded();
  }, [isLoading, isAuthenticated]);
  return null;
}

function Screen() {
  const status = usePlanner((s) => s.status);
  const welcome = useUi((s) => s.welcome);
  if (welcome || status === 'signedOut' || status === 'unreachable') return <Welcome />;
  if (status === 'loading') return <Spinner className="p-6" label="Opening Plot…" />;
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}
