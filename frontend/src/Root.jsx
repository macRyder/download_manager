import { useCallback, useEffect, useState } from 'react';
import App from './App';
import AuthCard from './components/AuthCard';
import SignIn from './components/SignIn';
import { Button } from './components/ui/button';
import { loadSession, onSessionEnd } from './auth';

/** True once if the server sent the user back because signing in failed. */
function takeSignInFailure() {
  const url = new URL(window.location.href);
  if (url.searchParams.get('signin') !== 'failed') return false;
  url.searchParams.delete('signin');
  window.history.replaceState(null, '', url);
  return true;
}

export default function Root() {
  const [session, setSession] = useState(null);
  const [isUnreachable, setIsUnreachable] = useState(false);
  // Why there is no session: 'failed' | 'expired' | 'signedOut'
  const [ended, setEnded] = useState(() => (takeSignInFailure() ? 'failed' : null));

  const load = useCallback(() => loadSession().then(
    (loaded) => {
      setSession(loaded);
      setIsUnreachable(false);
    },
    () => setIsUnreachable(true)
  ), []);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => onSessionEnd((reason) => {
    setSession(current => ({ ...current, authenticated: false }));
    setEnded(reason);
  }), []);

  if (session?.authenticated) return <App />;
  if (session) return <SignIn session={session} reason={ended} />;
  return (
    <AuthCard>
      {isUnreachable ? (
        <>
          <p role="alert" className="text-destructive">
            Could not reach the server. Check your connection and try again.
          </p>
          <Button onClick={load}>Try again</Button>
        </>
      ) : (
        <p role="status" className="text-muted-foreground">Loading…</p>
      )}
    </AuthCard>
  );
}
