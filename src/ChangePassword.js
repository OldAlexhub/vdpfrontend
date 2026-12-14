import { useState } from 'react';
import { api, confirmSession } from './api';
import { Brand } from './ui';
import './Settings.css';
export function PasswordForm({ user, onSaved, onSessionExpired }) {
  const [password, setPassword] = useState(''), [confirm, setConfirm] = useState(''), [current, setCurrent] = useState('');
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault(); setError(''); setNotice('');
    if (password !== confirm) { setError('The new passwords do not match.'); return; }
    setBusy(true);
    let saved = false;
    try {
      const result = await api('/auth/change-password', { method: 'POST', body: JSON.stringify({ password, currentPassword: current }) });
      saved = true; setPassword(''); setConfirm(''); setCurrent('');
      const verified = await confirmSession(result.user);
      setNotice('Password changed.'); onSaved(verified);
    } catch (failure) {
      if (saved || failure.status === 401) {
        setPassword(''); setConfirm(''); setCurrent('');
        const message = saved ? 'Your password was changed. Please sign in using your new password.'
          : 'Your session has ended. Your password was not changed. Please sign in again.';
        if (onSessionExpired) onSessionExpired(message); else setError(message);
      } else setError(failure.message);
    } finally { setBusy(false); }
  }
  return <form className="settings-form" aria-label="Change password" onSubmit={save}><fieldset disabled={busy}>
    {!user.mustChangePassword && <label>Current password<input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></label>}
    <label>New password<input type="password" autoComplete="new-password" minLength="8" maxLength="256" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
    <label>Confirm new password<input type="password" autoComplete="new-password" minLength="8" maxLength="256" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
    {error && <p role="alert" className="form-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    <button className="settings-primary">{busy ? 'Saving…' : 'Change password'}</button>
  </fieldset></form>;
}
export default function ChangePassword({ user, onSaved, onLogout, onSessionExpired }) {
  return <main className="password-required settings-page"><Brand /><section className="settings-card"><h1>Choose your password</h1><p>Welcome, {user.displayName}. Replace your temporary password before entering Compass Finance. Use at least eight characters.</p><PasswordForm user={user} onSaved={onSaved} onSessionExpired={onSessionExpired} /><button type="button" onClick={onLogout}>Sign out</button></section></main>;
}
