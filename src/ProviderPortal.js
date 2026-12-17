import { useEffect, useState } from 'react';
import { api } from './api';
import { Brand, Icon } from './ui';
import AccountMenu from './AccountMenu';
import Settings from './Settings';
import ProviderStatements from './ProviderStatements';
import ProviderPerformance from './ProviderPerformance';
import ProviderFinancials from './ProviderFinancials';
import './StaffPortal.css';
import './ProviderPortal.css';
export default function ProviderPortal({ user, onLogout, onSessionExpired, onUserUpdated }) {
  const [settings, setSettings] = useState(false), [data, setData] = useState(null), [error, setError] = useState('');
  const [section, setSection] = useState('performance');
  const [profile, setProfile] = useState(null);
  useEffect(() => { let active = true; api('/provider/profile').then((value) => { if (active) setData(value); }).catch((failure) => { if (active) { if (failure.status === 401) onSessionExpired(); else setError(failure.message); } }); return () => { active = false; }; }, [onSessionExpired]);
  return <div className="division-landing provider-portal">
    <header className="division-landing-header"><Brand /><div className="landing-account"><AccountMenu user={user} onSettings={() => setSettings(true)} /><button className="signout-button" onClick={onLogout}>Sign out</button></div></header>
    <main className="division-main">
      {settings ? <Settings user={user} onBack={() => setSettings(false)} onUserUpdated={onUserUpdated} onSessionExpired={onSessionExpired} /> : <>
        <div className="provider-hero"><span className="division-eyebrow">YOUR PROVIDER WORKSPACE</span><h1>Welcome, {user.displayName}</h1><p>Track performance and estimated income, review VDP statements and contact accounting.</p></div>
        {error && <p role="alert" className="form-error">{error}</p>}
        {!data && !error && <p role="status" className="provider-empty">Loading your profile…</p>}
        {data && !data.profiles.length && <p role="status" className="provider-empty">Your account has no provider profile in an active division. Your existing statements and contracts are retained.</p>}
        {data?.profiles.length > 0 && <>
          <ul className="provider-profiles" aria-label="Linked provider profiles">{data.profiles.map(row => <li key={`${row.division.id}:${row.provider.id}`}><Icon name="provider" /><div><strong>{row.provider.name}</strong><span>{row.division.name} · Provider {row.provider.providerNumber || 'number unavailable'}</span></div></li>)}</ul>
          <div className="provider-navigation" role="group" aria-label="Provider workspace">
            {[['performance', 'divisions', 'Performance'], ['financials', 'wallet', 'Financials'], ['statements', 'document', 'VDP Statements']].map(([id, icon, label]) =>
              <button key={id} aria-pressed={section === id} onClick={() => setSection(id)}><Icon name={icon} />{label}</button>)}
          </div>
          {section === 'performance' && <ProviderPerformance profile={profile} onProfile={setProfile} onSessionExpired={onSessionExpired} />}
          {section === 'financials' && <ProviderFinancials profile={profile} onProfile={setProfile} onSessionExpired={onSessionExpired} />}
          {section === 'statements' && <ProviderStatements onSessionExpired={onSessionExpired} />}
        </>}
      </>}
    </main><footer className="division-landing-footer"><span>Big Star Compass Finance</span><span>Provider portal</span></footer>
  </div>;
}
