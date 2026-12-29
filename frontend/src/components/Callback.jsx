import { useEffect, useState } from 'react';
import { handleCallback } from '../auth';
import { useSignIn } from '../hooks/useSignIn';
import AuthCard from './AuthCard';
import { Button } from './ui/button';

export default function Callback() {
  const [failed, setFailed] = useState(false);
  const { signIn, isBusy, error } = useSignIn();

  useEffect(() => {
    handleCallback().catch(() => setFailed(true));
  }, []);

  return (
    <AuthCard>
      {failed && !isBusy ? (
        <>
          <p role="alert" className="text-destructive">{error || 'Sign-in failed. Please try again.'}</p>
          <Button onClick={signIn}>Sign in</Button>
        </>
      ) : (
        <p role="status" className="text-muted-foreground">Signing in…</p>
      )}
    </AuthCard>
  );
}
