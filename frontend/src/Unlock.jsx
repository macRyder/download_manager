import { useState } from 'react';
import { getToken, setToken, clearToken, verifyToken } from './services/api';

const AUTH_ENABLED = import.meta.env.VITE_AUTH_ENABLED === 'true';

export default function Unlock({ children }) {
  const [authed, setAuthed] = useState(() => !!getToken());
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Auth is disabled (e.g. local dev) — render the app directly.
  if (!AUTH_ENABLED) return children;
  if (authed) return children;

  const submit = async (e) => {
    e.preventDefault();
    const token = value.trim();
    if (!token) return;
    setLoading(true);
    setError('');
    setToken(token);
    try {
      await verifyToken();
      setAuthed(true);
    } catch {
      clearToken();
      setError('Invalid access key. Try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="unlock">
      <form className="unlock-form" onSubmit={submit}>
        <h1>Download Manager</h1>
        <p>Enter your access key to continue.</p>
        <input
          type="password"
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(''); }}
          placeholder="Access key"
          autoFocus
        />
        {error && <div className="unlock-error">{error}</div>}
        <button type="submit" disabled={loading}>
          {loading ? 'Checking…' : 'Unlock'}
        </button>
      </form>
    </div>
  );
}
