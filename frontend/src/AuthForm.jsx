import { useState } from 'react';
import { api } from './api.js';

export default function AuthForm({ onSignIn }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const { token } = await api(signup ? '/auth/signup' : '/auth/login', { method: 'POST', body });
      onSignIn(token);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel auth">
      <h2>{signup ? 'Create an account' : 'Sign in'}</h2>
      <form onSubmit={submit}>
        <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
        <label>Password<input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'}
          required minLength={8} maxLength={72} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy}>{signup ? 'Create account' : 'Sign in'}</button>
      </form>
      <button className="secondary" type="button" disabled={busy} onClick={() => {
        setSignup(!signup);
        setError('');
      }}>{signup ? 'I already have an account' : 'Create an account'}</button>
    </section>
  );
}
