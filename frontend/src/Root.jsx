import { useEffect, useState } from 'react';
import App from './App';
import SignIn from './components/SignIn';
import Callback from './components/Callback';
import { isAuthEnabled, isAuthenticated, onSessionExpired } from './auth';

export default function Root() {
  const [expired, setExpired] = useState(false);
  useEffect(() => onSessionExpired(() => setExpired(true)), []);

  if (!isAuthEnabled()) return <App />;
  if (window.location.pathname === '/callback') return <Callback />;
  if (isAuthenticated() && !expired) return <App />;
  return <SignIn expired={expired} />;
}
