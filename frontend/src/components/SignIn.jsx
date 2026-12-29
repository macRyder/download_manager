import { useEffect, useState } from 'react';
import { canSignInAutomatically } from '../auth';
import { useSignIn } from '../hooks/useSignIn';
import AuthCard from './AuthCard';
import { Button } from './ui/button';

const MESSAGES = {
  expired: 'Your session has expired. Sign in again to continue.',
  signedOut: 'You are signed out of this app.',
  failed: 'Sign-in failed. Please try again.',
};

/**
 * Someone already signed in to Authentik goes straight through. `reason` is set
 * when a session ended or signing in failed; then nothing happens unasked.
 */
export default function SignIn({ session, reason }) {
  const [isAutomatic] = useState(() => !reason && canSignInAutomatically());
  const { signIn, isBusy, error } = useSignIn(session, isAutomatic);

  useEffect(() => {
    // Checked again because development mode runs effects twice
    if (isAutomatic && canSignInAutomatically()) signIn();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);

  return (
    <AuthCard>
      {error ? (
        <p role="alert" className="text-destructive">{error}</p>
      ) : (
        <p role="status" className="text-muted-foreground">
          {isBusy ? 'Signing in…' : MESSAGES[reason] || 'Sign in to continue.'}
        </p>
      )}
      {!isBusy && <Button onClick={signIn}>{error ? 'Try again' : 'Sign in'}</Button>}
    </AuthCard>
  );
}
