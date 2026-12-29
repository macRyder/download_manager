import { startLogin } from '../auth';

export default function SignIn({ expired = false }) {
  return (
    <div className="unlock">
      <div className="unlock-form">
        <h1>Download Manager</h1>
        <p>{expired ? 'Your session has expired. Sign in again to continue.' : 'Sign in to continue.'}</p>
        <button type="button" onClick={startLogin}>Sign In</button>
      </div>
    </div>
  );
}
