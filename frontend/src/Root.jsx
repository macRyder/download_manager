import App from './App';
import SignIn from './components/SignIn';
import Callback from './components/Callback';
import { isAuthEnabled, isAuthenticated } from './auth';

export default function Root() {
  if (!isAuthEnabled()) return <App />;
  if (window.location.pathname === '/callback') return <Callback />;
  if (isAuthenticated()) return <App />;
  return <SignIn />;
}
