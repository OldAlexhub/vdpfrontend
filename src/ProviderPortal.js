import { useEffect, useState } from 'react';
import { api } from './api';
import { Brand } from './ui';
import AccountMenu from './AccountMenu';
import Settings from './Settings';
import './StaffPortal.css';
export default function ProviderPortal({ user, onLogout, onSessionExpired, onUserUpdated }) {
  const [settings, setSettings] = useState(false), [data, setData] = useState(null), [error, setError] = useState('');
  useEffect(() => { let active = true; api('/provider/profile').then((value) => { if (active) setData(value); }).catch((failure) => { if (active) { if (failure.status === 401) onSessionExpired(); else setError(failure.message); } }); return () => { active = false; }; }, [onSessionExpired]);
  return <div className="division-landing"><header className="division-landing-header"><Brand /><div className="landing-account"><AccountMenu user={user} onSettings={() => setSettings(true)} /><button className="signout-button" onClick={onLogout}>Sign out</button></div></header><main className="division-main">
    {settings ? <Settings user={user} onBack={() => setSettings(false)} onUserUpdated={onUserUpdated} /> : <><h1>Welcome, {user.displayName}</h1><p>Your provider workspace</p>{error && <p role="alert" className="form-error">{error}</p>}{!data && !error && <p role="status">Loading your profile…</p>}{data?.profiles.map((row) => <section className="settings-card" key={`${row.division.id}:${row.provider.id}`}><h2>{row.provider.name}</h2><p>{row.division.name} · Provider number {row.provider.providerNumber || 'Not available'}</p></section>)}<section className="settings-card"><h2>Your statements</h2><p>No statements have been released to your portal yet.</p></section></>}
  </main><footer className="division-landing-footer">Compass Finance</footer></div>;
}
