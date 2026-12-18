import { useState } from 'react';
import { api } from './api';
import ContractCoreSettings, { coreDraft, corePayload } from './ContractCoreSettings';

export default function ContractRouteAmendment({ divisionId, providerId, onSaved, onCancel, onSessionExpired }) {
  const url = `/staff/divisions/${encodeURIComponent(divisionId)}/profiles/providers/${encodeURIComponent(providerId)}/contracts`;
  const [date, setDate] = useState('');
  const [base, setBase] = useState(null);
  const [draft, setDraft] = useState(null);
  const [hours, setHours] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    const profile = await api(`${url}?on=${date}`);
    const schedule = profile.view?.schedules.find(row => row.id === profile.view.activeEngineId);
    if (profile.owner?.id !== providerId || profile.owner.type !== 'provider' || profile.view?.on !== date ||
        !schedule || schedule.inherited || schedule.tuiMode !== 'tui') {
      throw new Error('Select a Monday covered by this provider’s TUI Schedule A.');
    }
    const amendments = profile.hoursAmendments;
    const core = amendments.currentRoutes?.routeSchedule ||
      (schedule.contractCore?.routes?.length ? schedule.contractCore : profile.signedSchedule);
    setDraft(coreDraft({ routes: core?.routes, timezone: amendments.timezone }));
    setBase({ scheduleRevisionId: schedule.selectedRevision.id, expectedRevisionId: amendments.expectedRevisionId,
      currentHours: profile.comparison?.signedHours ?? amendments.current?.weeklyHours,
      waiting: profile.comparison?.status === 'awaiting_assignment', compassHours: profile.compassWeek?.hours });
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!date || new Date(`${date}T00:00:00Z`).getUTCDay() !== 1) return setError('Choose a Monday.');
    setBusy(true);
    try {
      if (!base) return await load();
      if (!draft.routes.length) throw new Error('Enter at least one contracted route.');
      const saved = await api(`${url}/hours`, { method: 'POST', body: JSON.stringify({
        effectiveFrom: date, reason, expectedRevisionId: base.expectedRevisionId,
        ...(hours === '' ? {} : { weeklyHours: Number(hours) }),
        routeSchedule: { scheduleRevisionId: base.scheduleRevisionId, routes: corePayload(draft).routes },
      }) });
      onSaved(saved.effectiveFrom);
    } catch (failure) {
      if (failure.status === 401) onSessionExpired();
      else setError(failure.message);
    } finally { setBusy(false); }
  }

  return <form onSubmit={submit} aria-label="Amend Schedule A routes">
    <p className="contract-table-note">Choose a past or upcoming Monday to load the provider’s Schedule A. This keeps rates, agreements, Compass duty times and released statements unchanged.</p>
    <fieldset disabled={busy}>
      <div className="contract-hours-fields">
        <label>Effective Monday<input type="date" min="2026-01-01" max="2100-12-31" required readOnly={!!base} value={date} onChange={event => setDate(event.target.value)} /></label>
        {base && <>
          <label>New weekly hours (optional)<input type="number" min="0" max="100000" step="0.01" value={hours} onChange={event => setHours(event.target.value)} /></label>
          <label className="contract-hours-reason">Reason / reference<input maxLength={500} required value={reason} onChange={event => setReason(event.target.value)} /></label>
        </>}
      </div>
      {base && <>
        <p className="contract-table-note">Compass Monday target · {base.waiting ? 'Awaiting Compass assignment' : base.compassHours ?? 'Unavailable'}{base.currentHours != null && ` · Signed hours ${base.currentHours}`}. Leave weekly hours blank to keep the current entry. VDPs use the hours published by Compass.</p>
        {hours !== '' && Number.isFinite(base.compassHours) && Number(hours) !== base.compassHours && <p role="status" className="form-error">Signed hours differ from the Compass assignment of {base.compassHours} hours.</p>}
        <p className="contract-table-note">Include every contracted route, including unchanged routes. These windows apply until the next route amendment or Schedule A revision. Weekly hours apply until the next hours amendment.</p>
        <ContractCoreSettings routesOnly value={draft} onChange={setDraft} />
      </>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="engine-edit-actions">
        <button type="submit" className="engine-save">{busy ? 'Working…' : base ? 'Save route amendment' : 'Load route windows'}</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </fieldset>
  </form>;
}
