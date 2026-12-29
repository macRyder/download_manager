import { useEffect, useState } from 'react';
import App from './App';
import SignIn from './components/SignIn';
import Callback from './components/Callback';
import { isAuthEnabled, isAuthenticated, onSessionEnd } from './auth';

export default function Root() {
  const [ended, setEnded] = useState(null); // 'expired' | 'signedOut'
  useEffect(() => onSessionEnd(setEnded), []);

  if (!isAuthEnabled()) return <App />;
  if (window.location.pathname === '/callback') return <Callback />;
  if (isAuthenticated() && !ended) return <App />;
  return <SignIn reason={ended} />;
}
