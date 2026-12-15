import { useEffect, useState } from 'react';
import { api } from './api';

const date = value => value ? new Date(value).toLocaleString('en-US', { timeZone: 'America/New_York' }) : 'Not yet completed';
export default function SourceSyncSettings() {
  const [status, setStatus] = useState(null), [error, setError] = useState(''), [starting, setStarting] = useState(false), [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let stopped = false, inFlight = false;
    const controller = new AbortController();
    const load = async () => {
      if (inFlight) return; inFlight = true;
      try { const value = await api('/staff/source-sync', { signal: controller.signal }); if (!stopped) { setStatus(value); setError(''); } }
      catch (failure) { if (!stopped) setError(failure.message); } finally { inFlight = false; }
    };
    void load(); const timer = setInterval(load, 10000);
    return () => { stopped = true; clearInterval(timer); controller.abort(); };
  }, [refresh]);
  async function sync() {
    setStarting(true); setError('');
    try { await api('/staff/source-sync', { method: 'POST', body: '{}' }); setStatus(previous => ({ ...previous, running: true })); setRefresh(value => value + 1); }
    catch (failure) { setError(failure.message); } finally { setStarting(false); }
  }
  return <section className="settings-card"><h2>Warehouse data sync</h2>
    <p>Reports reconcile at 6 p.m. and midnight Eastern time. Opening a screen uses saved results. Changed source records replace their current values without counting twice; previous versions and manual corrections are retained. Sync now checks for updates immediately. Invoice saves and statement reviews also verify current evidence.</p>
    {error && <p role="alert" className="form-error">{error}</p>}
    {!status ? <p role="status">Loading sync status…</p> : !status.available ? <p>Connect the project MongoDB database to enable saved warehouse data.</p> : <>
      <table className="settings-permissions"><tbody>
        <tr><th scope="row">Status</th><td>{status.running ? 'Syncing…' : status.failed ? 'Needs attention — previous data retained' : 'Ready'}</td></tr>
        <tr><th scope="row">Last successful sync</th><td>{date(status.lastSuccessAt)} (New York)</td></tr>
        <tr><th scope="row">Schedule</th><td>6 p.m. and midnight (Eastern)</td></tr>
        <tr><th scope="row">Next reconciliation</th><td>{date(status.nextSyncAt)} (New York)</td></tr>
        <tr><th scope="row">Changed data feeds</th><td>{status.changed ?? 0}</td></tr>
        <tr><th scope="row">{status.retention === 'current_results' ? 'New cached results' : 'New record versions'}</th><td>{status.newVersions ?? 0}</td></tr>
        {!!status.failed && <tr><th scope="row">Feeds to retry</th><td>{status.failed}</td></tr>}
      </tbody></table>
      <button className="settings-primary" disabled={starting || status.running} onClick={sync}>{starting || status.running ? 'Syncing…' : 'Sync now'}</button>
    </>}
  </section>;
}
