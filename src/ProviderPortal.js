import { useEffect, useState } from 'react';
import { api } from './api';
import { Brand } from './ui';
import AccountMenu from './AccountMenu';
import Settings from './Settings';
import ProviderStatements from './ProviderStatements';
import ProviderPerformance from './ProviderPerformance';
import './StaffPortal.css';
export default function ProviderPortal({ user, onLogout, onSessionExpired, onUserUpdated }) {
  const [settings, setSettings] = useState(false), [data, setData] = useState(null), [error, setError] = useState('');
  const [section, setSection] = useState('performance');
  useEffect(() => { let active = true; api('/provider/profile').then((value) => { if (active) setData(value); }).catch((failure) => { if (active) { if (failure.status === 401) onSessionExpired(); else setError(failure.message); } }); return () => { active = false; }; }, [onSessionExpired]);
  return <div className="division-landing"><header className="division-landing-header"><Brand /><div className="landing-account"><AccountMenu user={user} onSettings={() => setSettings(true)} /><button className="signout-button" onClick={onLogout}>Sign out</button></div></header><main className="division-main">
    {settings ? <Settings user={user} onBack={() => setSettings(false)} onUserUpdated={onUserUpdated} onSessionExpired={onSessionExpired} /> : <><h1>Welcome, {user.displayName}</h1>{error && <p role="alert" className="form-error">{error}</p>}{!data && !error && <p role="status">Loading your profile…</p>}{data && <><p className="provider-profile-summary">{data.profiles.map(row => `${row.provider.name} · ${row.division.name} · Provider ${row.provider.providerNumber || 'number unavailable'}`).join(' | ')}</p><div className="vdp-tabs" role="group" aria-label="Provider workspace"><button aria-pressed={section === 'performance'} onClick={() => setSection('performance')}>Performance</button><button aria-pressed={section === 'statements'} onClick={() => setSection('statements')}>VDP statements</button></div>{section === 'performance' ? <ProviderPerformance onSessionExpired={onSessionExpired} /> : <ProviderStatements onSessionExpired={onSessionExpired} />}</>}</>}
  </main><footer className="division-landing-footer">Compass Finance</footer></div>;
}
