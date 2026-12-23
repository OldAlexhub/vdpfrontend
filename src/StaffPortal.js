import { lazy, useEffect, useState } from 'react';
import { Brand, Icon } from './ui';
import { divisionChoices } from './dartPrograms';
import useDivisions from './useDivisions';
import ScreenBoundary from './ScreenBoundary';
import AccountMenu from './AccountMenu';
import { PermissionContext } from './Permissions';
import './StaffPortal.css';

const DivisionWorkspace = lazy(() => import('./DivisionWorkspace'));
const Settings = lazy(() => import('./Settings'));

const serviceLabel = (type) => type === 'uber' ? 'Uber' : type.charAt(0).toUpperCase() + type.slice(1).replaceAll('_', ' ');
const displayCode = (code) => code.replaceAll('_', ' ');
const timezoneLabel = (timezone) => ({
  'America/New_York': 'Eastern time',
  'America/Chicago': 'Central time',
  'America/Los_Angeles': 'Pacific time',
  'America/Denver': 'Mountain time',
}[timezone] || timezone.replaceAll('_', ' ') || 'Time zone not set');

function DivisionCard({ division, onSelect }) {
  return <button className="division-card" onClick={() => onSelect(division.id)} aria-label={'Open ' + division.name}>
    <span className="division-card-top">
      <span className="division-code">{displayCode(division.code) || 'DIVISION'}</span>
      <span className={'service-badge' + (division.serviceType === 'uber' ? ' service-badge-uber' : '')}>{serviceLabel(division.serviceType)}</span>
    </span>
    <span className="division-name">{division.name}</span>
    <span className="division-card-bottom"><span className="division-open">Select division</span>{!division.active && <span className="division-inactive">Inactive</span>}<span className="division-select-mark" aria-hidden="true"><Icon name="check" width="14" height="14" /></span></span>
  </button>;
}

export default function StaffPortal({ user, onLogout, onSessionExpired, onUserUpdated }) {
  const directory = useDivisions(onSessionExpired);
  const [query, setQuery] = useState('');
  const [statementStart, setStatementStart] = useState(null);
  const [programPage, setProgramPage] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [selectionNotice, setSelectionNotice] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const selectedDivision = directory.divisions.find((division) => division.id === selectedId);
  const choices = divisionChoices(directory.divisions);
  const workspace = choices.find(row => row.id === selectedId || row.programs?.some(program => program.id === selectedId));
  const firstName = (user.displayName || user.username).split(' ')[0];
  const initials = (user.displayName || user.username).split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  const normalizedQuery = query.toLowerCase().trim().replaceAll('_', ' ');
  const visibleDivisions = choices.filter(choice => [choice, ...(choice.programs || [])].some(division =>
    [division.name, displayCode(division.code), division.serviceType, timezoneLabel(division.timezone)]
      .some(value => value.toLowerCase().includes(normalizedQuery))));

  useEffect(() => {
    document.title = (workspace?.name || 'Divisions') + ' | Compass Finance';
  }, [workspace?.name]);

  useEffect(() => {
    if (selectedId && directory.loaded && !selectedDivision) {
      setSelectedId(null);
      setSelectionNotice('That division is no longer in the directory. Please choose another division.');
    }
  }, [selectedId, selectedDivision, directory.loaded]);

  async function logout() {
    setSigningOut(true);
    setLogoutError('');
    try { await onLogout(); } catch (error) { setLogoutError(error.message); } finally { setSigningOut(false); }
  }

  function selectDivision(id, statement = null, page = null) {
    setProgramPage(page);
    setStatementStart(statement);
    setSelectionNotice('');
    setSelectedId(id);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function clearFilters() { setQuery(''); }

  function backToDivisions() { setSelectedId(null); }

  const updatedTime = directory.refreshedAt && !Number.isNaN(Date.parse(directory.refreshedAt))
    ? new Date(directory.refreshedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null;

  return <PermissionContext.Provider value={user}><div className={'division-landing' + (selectedDivision ? ' division-landing-workspace' : '')}>
    <header className="division-landing-header">
      <Brand />
      <div className="landing-account">
        <span className="landing-avatar">{initials}</span>
        <AccountMenu user={user} onSettings={() => setShowSettings(true)} />
        <button className="signout-button" onClick={logout} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
      </div>
    </header>
      <main className={'division-main' + (selectedDivision ? ' division-main-workspace' : '')}>
        {logoutError && <div className="form-error" role="alert">{logoutError}</div>}
        <ScreenBoundary key={showSettings ? 'settings' : selectedId || 'divisions'}>
        {showSettings ? <Settings user={user} onBack={() => setShowSettings(false)} onUserUpdated={onUserUpdated} onSessionExpired={onSessionExpired} /> : selectedDivision ? <DivisionWorkspace key={selectedDivision.id} division={selectedDivision} divisions={directory.divisions} workspace={workspace} programPage={programPage} onProgramChange={(id, page) => selectDivision(id, null, page)} statementStart={statementStart} onStatementService={selectDivision} onBack={backToDivisions} onSessionExpired={onSessionExpired} /> : <>
          <section className="division-hero" aria-labelledby="division-title">
            <span className="division-eyebrow">WELCOME BACK, {firstName.toUpperCase()}</span>
            <h1 id="division-title">Choose your division.</h1>
            <p>Select an available workspace to continue.</p>
          </section>

          <section className="division-directory" aria-label="Division directory">
            <div className="directory-toolbar">
              <div className="directory-title"><h2>Available divisions</h2>{directory.loaded && <span className="landing-division-count">{choices.length} available</span>}</div>
              <div className="directory-controls"><div className="division-search"><Icon name="search" width="19" height="19" /><label htmlFor="division-search" className="sr-only">Search divisions</label><input id="division-search" type="search" placeholder="Search by name or code" value={query} onChange={(event) => setQuery(event.target.value)} />{query && <button onClick={() => setQuery('')} aria-label="Clear search"><Icon name="close" width="16" height="16" /></button>}</div><button className="refresh-divisions" onClick={directory.refresh} disabled={directory.refreshing} aria-label="Refresh divisions"><Icon name="refresh" width="18" height="18" />{directory.refreshing ? 'Refreshing' : 'Refresh'}</button></div>
            </div>
            {selectionNotice && <p className="directory-notice" role="status">{selectionNotice}</p>}
            {directory.error && <div className="directory-error" role="alert"><Icon name="refresh" /><div><strong>{directory.loaded ? 'The latest update is unavailable.' : 'The division directory is unavailable.'}</strong><p>{directory.loaded ? 'Showing the last loaded list. We will keep trying to refresh it.' : directory.error}</p></div><button onClick={directory.refresh} disabled={directory.refreshing}>Try again</button></div>}
            {!directory.loaded && directory.refreshing && <><p className="sr-only" role="status">Loading divisions…</p><div className="division-grid" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <div className="division-skeleton" key={index}><span /><span /><span /><span /></div>)}</div></>}
            {directory.loaded && visibleDivisions.length > 0 && <div className="division-grid">{visibleDivisions.map((division) => <DivisionCard key={division.id} division={division} onSelect={selectDivision} />)}</div>}
            {directory.loaded && visibleDivisions.length === 0 && <div className="division-empty"><span className="division-empty-icon"><Icon name={choices.length ? 'search' : 'divisions'} width="30" height="30" /></span><h3>{choices.length ? 'No matching divisions' : 'No divisions reported yet'}</h3><p>{choices.length ? 'Try a different division name or code.' : 'Enabled divisions will appear here when your account has access.'}</p>{choices.length > 0 && <button onClick={clearFilters}>Clear filters</button>}</div>}
            {directory.loaded && <div className="directory-results" role="status">Showing {visibleDivisions.length} of {choices.length} divisions</div>}
          </section>
        </>}
        </ScreenBoundary>
        {!showSettings && !selectedDivision && <div className="directory-sync"><span><Icon name="refresh" width="15" height="15" />{directory.refreshing ? 'Checking for updates…' : directory.error ? 'Waiting for the next update' : updatedTime ? 'Updated ' + updatedTime : 'Waiting for division data'}</span><span>Refreshes automatically every 30 seconds</span></div>}
        {selectedDivision && directory.error && <div className="directory-error" role="alert"><p>The latest update is unavailable. These are the last loaded division details.</p><button onClick={directory.refresh} disabled={directory.refreshing}>Try again</button></div>}
      </main>
      <footer className="division-landing-footer">Compass Finance <span>A clearer way forward.</span></footer>
  </div></PermissionContext.Provider>;
}
