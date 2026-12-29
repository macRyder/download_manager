import { useState } from 'react';
import { startLogin } from '../auth';

/** Starts signing in, keeping track of progress and of why it could not start. */
export function useSignIn(session, startsBusy = false) {
  const [isBusy, setIsBusy] = useState(startsBusy);
  const [error, setError] = useState(null);

  const signIn = async () => {
    setIsBusy(true);
    setError(null);
    try {
      await startLogin(session); // leaves the page
    } catch (err) {
      setError(err.message);
      setIsBusy(false);
    }
  };

  return { signIn, isBusy, error };
}
