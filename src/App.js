import { lazy, useCallback, useEffect, useState } from 'react';
import './App.css';
import { Brand, Icon } from './ui';
import { api, confirmSession } from './api';
import ChangePassword from './ChangePassword';
import ScreenBoundary from './ScreenBoundary';

const StaffPortal = lazy(() => import('./StaffPortal'));
const ProviderPortal = lazy(() => import('./ProviderPortal'));
const ContractSigning = lazy(() => import('./ContractSigning'));
const DocumentViewer = lazy(() => import('./DocumentViewer'));

export function Login({ onLogin, initialError, initialRole = 'staff' }) {
  const [role, setRole] = useState(initialRole);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const isStaff = role === 'staff';

  function chooseRole(nextRole) {
    setRole(nextRole);
    setPassword('');
    setShowPassword(false);
    setError('');
  }

  async function signIn(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const result = await api('/auth/login', { method: 'POST', body: JSON.stringify({ username, password, role }) });
      onLogin(await confirmSession(result.user));
    } catch (failure) {
      setPassword('');
      setError(failure.message);
    } finally {
      setSubmitting(false);
    }
  }

  return <main className="login-page">
    <header className="login-header"><Brand /><span>Staff &amp; provider workspace</span></header>
    <section className="welcome-panel" aria-label="About Compass Finance">
      <div className="welcome-copy">
        <span className="eyebrow">COMPASS FINANCE</span>
        <h1>A clear view.<br />Every cycle.</h1>
        <p>Your operations, statements and conversations. Together in one workspace.</p>
      </div>
      <ul className="welcome-features">
        <li><Icon name="document" /><div><strong>Statements with clarity</strong><span>Review each cycle and its supporting detail.</span></div></li>
        <li><Icon name="vehicle" /><div><strong>Performance in focus</strong><span>Stay connected to the work behind the numbers.</span></div></li>
        <li><Icon name="provider" /><div><strong>A shared conversation</strong><span>Keep provider questions and reviews together.</span></div></li>
      </ul>
      <div className="welcome-footer"><span className="small-line" />Built around the people behind the work.</div>
    </section>

    <section className="signin-panel" aria-labelledby="signin-title">
      <div className="signin-content">
        <div className="section-kicker">WELCOME BACK</div>
        <h2 id="signin-title">Sign in to your workspace.</h2>
        <p className="signin-description">Choose your portal, then enter your details.</p>
        <fieldset className="portal-picker" disabled={submitting}>
          <legend className="sr-only">Choose your portal</legend>
          {[['staff', 'Staff', 'For our internal team'], ['provider', 'Provider', 'For our service partners']].map(([value, title, description]) => (
            <label className={'portal-choice' + (role === value ? ' is-selected' : '')} key={value}>
              <input type="radio" name="portal" value={value} checked={role === value} onChange={() => chooseRole(value)} />
              <div className="choice-top"><Icon name={value} /><span className="choice-indicator">{role === value && <Icon name="check" width="12" height="12" />}</span></div>
              <strong>{title}</strong><span className="choice-description">{description}</span>
            </label>
          ))}
        </fieldset>

        <form onSubmit={signIn} aria-label={(isStaff ? 'Staff' : 'Provider') + ' sign in'} aria-busy={submitting}>
          <div className="form-heading"><h3>{isStaff ? 'Staff' : 'Provider'} sign in</h3></div>
          {!isStaff && <p className="provider-notice">Use your Orion provider ID as your username. Your first sign-in will ask you to choose a new password.</p>}
          <div className="form-field"><label htmlFor="username">Username</label><input id="username" name="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Enter your username" autoComplete="username" autoCapitalize="none" spellCheck="false" maxLength={100} required disabled={submitting} /></div>
          <div className="form-field"><label htmlFor="password">Password</label><div className="password-field"><input id="password" name="password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" autoComplete="current-password" maxLength={256} required disabled={submitting} /><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)} disabled={submitting}><Icon name="eye" width="20" height="20" /></button></div></div>
          {(error || initialError) && <div className="form-error" role="alert">{error || initialError}</div>}
          <button className="primary-button" type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in to ' + (isStaff ? 'staff' : 'provider') + ' portal'}</button>
        </form>
        <div className="signin-note"><Icon name="lock" width="17" height="17" /><p>VDP statements, reporting and provider collaboration.</p></div>
      </div>
      <footer className="signin-footer"><span>Compass Finance</span><span>Thoughtfully connected.</span></footer>
    </section>
  </main>;
}

function FinanceApp() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState('');
  const [signInRole, setSignInRole] = useState('staff');
  const expireSession = useCallback((message) => {
    setSignInRole(user?.role || 'staff'); setUser(null);
    setConnectionError(typeof message === 'string' ? message : 'Your session has ended. Please sign in again.');
  }, [user?.role]);

  useEffect(() => {
    let active = true;
    api('/auth/session').then((result) => { if (active) setUser(result.user); })
      .catch((error) => { if (active) setConnectionError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    document.title = (user ? (user.role === 'staff' ? 'Divisions' : 'Provider portal') : 'Sign in') + ' | Compass Finance';
  }, [user]);

  async function logout() {
    if (user) await api('/auth/logout', { method: 'POST' });
    setUser(null);
    setConnectionError('');
  }

  if (loading) return <main className="loading-screen"><Brand /><p role="status">Opening your workspace…</p></main>;
  if (user?.mustChangePassword) return <ChangePassword user={user} onSaved={setUser} onLogout={logout} onSessionExpired={expireSession} />;
  if (user?.role === 'staff') return <StaffPortal user={user} onLogout={logout} onSessionExpired={expireSession} onUserUpdated={setUser} />;
  if (user?.role === 'provider') return <ProviderPortal user={user} onLogout={logout} onSessionExpired={expireSession} onUserUpdated={setUser} />;
  return <Login initialRole={signInRole} initialError={connectionError} onLogin={(nextUser) => { setConnectionError(''); setUser(nextUser); }} />;
}

export default function App() {
  const match = window.location.pathname.match(/^\/contract-sign\/([A-Za-z0-9_-]{43})\/?$/);
  return <ScreenBoundary>
    {window.location.pathname === '/document' ? <DocumentViewer /> : match ? <ContractSigning token={match[1]} /> : <FinanceApp />}
  </ScreenBoundary>;
}
