import { useEffect, useState } from 'react';
import { handleCallback } from '../auth';

export default function Callback() {
  const [error, setError] = useState('');

  useEffect(() => {
    handleCallback().catch(() => setError('Sign-in failed. Please try again.'));
  }, []);

  return (
    <div className="unlock">
      <div className="unlock-form">
        {error ? <div className="unlock-error">{error}</div> : <p>Signing in…</p>}
      </div>
    </div>
  );
}
