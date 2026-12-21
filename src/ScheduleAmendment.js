import { useState } from 'react';
import { api } from './api';
import ContractCoreSettings, { ContractCoreSummary, coreDraft, corePayload } from './ContractCoreSettings';
import TuiSettings, { tuiDraft, tuiPayload } from './TuiSettings';

const price = cents => cents == null ? '' : (cents / 100).toFixed(2);
const dollars = cents => cents == null ? 'Not set' : '$' + price(cents);
const fields = { baseCents: 'trip fare', middleCents: 'middle-mile fare', mileCents: 'excess-mile rate' };
const editable = rate => !['fuel', 'reference'].includes(rate.role);

function changedRates(schedule, rates, tui, changes) {
  function compare(label, before, after) {
    if (before === after) return;
    if (after == null) throw new Error('Enter an amount for ' + label + '.');
    changes.push([label, dollars(before), dollars(after)]);
  }
  const amounts = rates.map((rate, i) => {
    const amount = rate.amount === '' ? null : Math.round(Number(rate.amount) * 100);
    compare(rate.label, schedule.rates[i].amountCents, amount);
    return amount;
  });
  const tiers = tuiPayload(tui).tiers.map((tier, i) => {
    const amounts = {};
    for (const [key, label] of Object.entries(fields)) {
      compare(tier.minPercent + '% TUI ' + label, schedule.tui.tiers[i][key], tier[key]);
      amounts[key] = tier[key];
    }
    return amounts;
  });
  return { scheduleRevisionId: schedule.selectedRevision.id, amounts, tiers };
}

export default function ScheduleAmendment({ divisionId, providerId, onSaved, onCancel, onSessionExpired }) {
  const url = `/staff/divisions/${encodeURIComponent(divisionId)}/profiles/providers/${encodeURIComponent(providerId)}/contracts`;
  const [date, setDate] = useState('');
  const [base, setBase] = useState(null);
  const [selected, setSelected] = useState({});
  const [draft, setDraft] = useState(null);
  const [rates, setRates] = useState([]);
  const [tui, setTui] = useState(null);
  const [hours, setHours] = useState('');
  const [reason, setReason] = useState('');
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    const profile = await api(`${url}?on=${date}`);
    const amendments = profile.hoursAmendments;
    if (profile.owner?.id !== providerId || profile.owner.type !== 'provider' || profile.view?.on !== date || !amendments)
      throw new Error('Reload this provider’s profile before making changes.');
    const schedule = profile.view.schedules.find(row => row.id === profile.view.activeEngineId && !row.inherited);
    const core = amendments.currentRoutes?.routeSchedule ||
      (schedule?.contractCore?.routes?.length ? schedule.contractCore : profile.signedSchedule);
    const windows = { routes: core?.routes || [], timezone: amendments.timezone };
    const currentHours = profile.comparison?.signedHours ?? amendments.current?.weeklyHours ??
      schedule?.contractCore?.weeklyHours ?? profile.signedSchedule?.weeklyHours;
    setHours(currentHours ?? '');
    setDraft(coreDraft(windows));
    setRates((schedule?.rates || []).map(rate => ({ ...rate, amount: price(rate.amountCents) })));
    setTui(tuiDraft(schedule?.tui));
    setSelected({});
    setBase({ schedule, windows, currentHours, expectedRevisionId: amendments.expectedRevisionId,
      waiting: profile.comparison?.status === 'awaiting_assignment', compassHours: profile.compassWeek?.hours });
  }

  function prepare() {
    const changes = [];
    const input = { effectiveFrom: date, reason: reason.trim(), expectedRevisionId: base.expectedRevisionId,
      expectedScheduleId: base.schedule?.selectedRevision.id ?? null };
    if (!input.reason) throw new Error('Enter a reason or reference.');
    if (selected.rates) {
      const rateSchedule = changedRates(base.schedule, rates, tui, changes);
      if (changes.length) input.rateSchedule = rateSchedule;
    }
    if (selected.hours && hours !== '' && Number(hours) !== base.currentHours) {
      input.weeklyHours = Number(hours);
      changes.push(['Contracted hours / week', base.currentHours ?? 'Not set', input.weeklyHours]);
    }
    if (selected.routes) {
      const routes = corePayload(draft).routes;
      if (!routes.length) throw new Error('Enter at least one contracted route.');
      if (JSON.stringify(routes) !== JSON.stringify(base.windows.routes))
        input.routeSchedule = { scheduleRevisionId: input.expectedScheduleId, routes };
    }
    if (!changes.length && !input.routeSchedule) throw new Error('Change a rate, contracted hours or a route window before reviewing.');
    setReview({ input, changes });
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!date || new Date(date + 'T00:00:00Z').getUTCDay() !== 1) return setError('Choose a Monday.');
    setBusy(true);
    try {
      if (!base) return await load();
      if (!review) return prepare();
      const saved = await api(url + '/hours', { method: 'POST', body: JSON.stringify(review.input) });
      onSaved(saved.effectiveFrom);
    } catch (failure) {
      if (failure.status === 401) onSessionExpired();
      else setError(failure.message);
    } finally { setBusy(false); }
  }

  function option(key, label, disabled = false) {
    return <label><input type="checkbox" checked={!!selected[key]} disabled={disabled}
      onChange={event => setSelected({ ...selected, [key]: event.target.checked })} />{label}</label>;
  }
  const rateField = (index, key, next) => setRates(rates.map((row, i) => i === index ? { ...row, [key]: next } : row));
  return <form onSubmit={submit} aria-label="Amend Schedule A">
    <fieldset disabled={busy}>
      {!base ? <>
        <p className="contract-table-note">Choose a past or upcoming Monday to load the terms in effect that week.</p>
        <label>Effective Monday<input type="date" min="2026-01-01" max="2100-12-31" required value={date} onChange={event => setDate(event.target.value)} /></label>
      </> : review ? <section className="amendment-review" aria-label="Review Schedule A changes">
        <h4>Review changes from Monday, {date}</h4>
        <p>{review.input.reason}</p>
        {!!review.changes.length && <table className="contract-entry-table"><thead><tr><th>Term</th><th>Current</th><th>New</th></tr></thead>
          <tbody>{review.changes.map(([label, before, after], i) => <tr key={i}><th>{label}</th><td>{before}</td><td><strong>{after}</strong></td></tr>)}</tbody></table>}
        {review.input.routeSchedule && <>
          <h5>Previous route windows</h5><ContractCoreSummary value={base.windows} />
          <h5>New route windows</h5><ContractCoreSummary value={{ ...review.input.routeSchedule, timezone: draft.timezone }} />
        </>}
        <p>Each change applies until the next change to that term. Released and approved statements stay fixed.</p>
        {(review.input.routeSchedule || review.input.weeklyHours != null) && <p>Finance will check the assignment after Compass syncs. VDPs use the weekly hours Compass publishes.</p>}
      </section> : <>
        <div className="profile-contract-heading"><h4>Effective Monday · {date}</h4>
          <button type="button" onClick={() => { setBase(null); setError(''); setReason(''); }}>Change date</button></div>
        <div className="amendment-options" role="group" aria-label="Choose terms to amend">
          {option('rates', 'Rates', !tui || !rates.some(editable))}
          {option('hours', 'Contracted hours')}
          {option('routes', 'Route windows', base.schedule?.tuiMode !== 'tui')}
        </div>
        {!base.schedule && <p>Assign a Schedule A for this Monday to amend rates or route windows.</p>}
        {selected.rates && (tui.method === 'distance_bands'
          ? <TuiSettings value={tui} onChange={setTui} rules={base.schedule.rules} rates={rates} rateField={rateField} editBase lockStructure ratesOnly />
          : <div className="contract-hours-fields">{rates.map((rate, i) => editable(rate) && <label key={i}>{rate.label} ($ / {rate.unit})
            <input inputMode="decimal" pattern="[0-9]{1,6}([.][0-9]{1,2})?" value={rate.amount} onChange={event => rateField(i, 'amount', event.target.value)} /></label>)}</div>)}
        {selected.hours && <div className="contract-hours-fields">
          <label>Weekly hours<input type="number" min="0" max="100000" step="0.01" required value={hours} onChange={event => setHours(event.target.value)} /></label>
          <p className="contract-table-note">Compass Monday target · {base.waiting ? 'Awaiting assignment' : base.compassHours ?? 'Unavailable'}</p>
        </div>}
        {selected.routes && <ContractCoreSettings routesOnly value={draft} onChange={setDraft} />}
        <div className="contract-hours-fields"><label className="contract-hours-reason">Reason / reference<input maxLength={500} required value={reason} onChange={event => setReason(event.target.value)} /></label></div>
      </>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="engine-edit-actions">
        <button type="submit" className="engine-save">{busy ? 'Working…' : review ? 'Confirm and save' : base ? 'Review changes' : 'Load Schedule A'}</button>
        {review && <button type="button" onClick={() => { setReview(null); setError(''); }}>Back to edit</button>}
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </fieldset>
  </form>;
}
