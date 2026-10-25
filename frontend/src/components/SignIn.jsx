import { startLogin } from '../auth';

export default function SignIn() {
  return (
    <div className="unlock">
      <div className="unlock-form">
        <h1>Download Manager</h1>
        <p>Sign in to continue.</p>
        <button type="button" onClick={startLogin}>Sign In</button>
      </div>
    </div>
  );
}
