import { useState } from 'react';
import { api } from './api';
import { usePermissions } from './Permissions';

export default function ContractHoursAmendments({ divisionId, divisionCode, providerId, value, on, onSaved, onSessionExpired }) {
  const can = usePermissions();
  const [editing, setEditing] = useState(false), [hours, setHours] = useState(''), [effectiveFrom, setEffectiveFrom] = useState(''), [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!effectiveFrom || new Date(`${effectiveFrom}T00:00:00Z`).getUTCDay() !== 1) { setError('Choose a Monday. The target stays fixed for the whole week.'); return; }
    setBusy(true);
    try {
      const saved = await api(`/staff/divisions/${encodeURIComponent(divisionId)}/profiles/providers/${encodeURIComponent(providerId)}/contracts/hours`, {
        method: 'POST', body: JSON.stringify({ weeklyHours: hours === '' ? null : Number(hours), effectiveFrom, reason, expectedRevisionId: value.expectedRevisionId }),
      });
      onSaved(saved.effectiveFrom);
    } catch (failure) {
      if (failure.status === 401) onSessionExpired(); else setError(failure.message);
    } finally { setBusy(false); }
  }
  return <section className="contract-hours-amendments" aria-label="Contracted hours amendments">
    <div className="profile-contract-heading"><h4>Contracted weekly hours</h4>
      {can('contracts.edit') && !editing && <button type="button" onClick={() => { setHours(value.current?.weeklyHours ?? ''); setEditing(true); }}>Amend contracted hours</button>}
    </div>
    <p className="contract-table-note">{value.current ? `${value.current.weeklyHours} hours / week from ${value.current.effectiveFrom}` : divisionCode === 'DIV_13' ? 'Weekly targets use the Compass master at Monday midnight in the division timezone.' : `Orion weekly targets apply as of ${on}.`}</p>
    {editing && <form onSubmit={save}>
      <p className="contract-table-note">Applies from the selected Monday until the next hours amendment. Current drafts recalculate; released and approved statements stay fixed. Differences from Compass remain flagged for review.</p>
      <fieldset disabled={busy}><div className="contract-hours-fields">
        <label>Weekly hours<input type="number" min="0" max="100000" step="0.01" required value={hours} onChange={event => setHours(event.target.value)} /></label>
        <label>Effective Monday<input type="date" min="2026-01-01" max="2100-12-31" required value={effectiveFrom} onChange={event => setEffectiveFrom(event.target.value)} /></label>
        <label className="contract-hours-reason">Reason / reference<input maxLength={500} required value={reason} onChange={event => setReason(event.target.value)} placeholder="For example: confirmed run-cut change" /></label>
      </div>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="engine-edit-actions"><button type="submit" className="engine-save">{busy ? 'Saving…' : 'Save hours amendment'}</button><button type="button" onClick={() => { setEditing(false); setError(''); }}>Cancel</button></div></fieldset>
    </form>}
    {value.history.length > 0 && <details className="engine-history"><summary>Hours amendment history ({value.history.length})</summary>
      <div className="statement-table-scroll"><table className="contract-entry-table"><thead><tr><th>Effective dates</th><th>Hours / week</th><th>Reason / reference</th><th>Recorded by</th></tr></thead><tbody>
        {[...value.history].reverse().map(row => <tr key={row.id}><td>{row.effectiveFrom}{row.effectiveThrough ? ` through ${row.effectiveThrough}` : ' onward'}{row.superseded && <small> · Superseded correction</small>}</td><td>{row.weeklyHours}</td><td>{row.reason}</td><td>{row.createdBy.name}<small> · {new Date(row.createdAt).toLocaleString('en-US', { timeZone: 'America/New_York' })} ET</small></td></tr>)}
      </tbody></table></div>
    </details>}
  </section>;
}
