import { startLogin } from '../auth';
import AuthCard from './AuthCard';
import { Button } from './ui/button';

const MESSAGES = {
  expired: 'Your session has expired. Sign in again to continue.',
  signedOut: 'You are signed out of this app.',
};

export default function SignIn({ reason }) {
  return (
    <AuthCard>
      <p className="text-muted-foreground">{MESSAGES[reason] || 'Sign in to continue.'}</p>
      <Button onClick={startLogin}>Sign in</Button>
    </AuthCard>
  );
}
