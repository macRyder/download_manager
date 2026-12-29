import { useEffect, useState } from 'react';
import { handleCallback, startLogin } from '../auth';
import AuthCard from './AuthCard';
import { Button } from './ui/button';

export default function Callback() {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    handleCallback().catch(() => setFailed(true));
  }, []);

  return (
    <AuthCard>
      {failed ? (
        <>
          <p role="alert" className="text-destructive">Sign-in failed. Please try again.</p>
          <Button onClick={startLogin}>Sign in</Button>
        </>
      ) : (
        <p role="status" className="text-muted-foreground">Signing in…</p>
      )}
    </AuthCard>
  );
}
