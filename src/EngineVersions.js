import { useState } from 'react';
import { api } from './api';
import FuelSettings from './FuelSettings';
import ProfileContractFields from './ProfileContractFields';
import TuiSettings, { TuiHistory, tuiDraft, tuiPayload } from './TuiSettings';
import { usePermissions } from './Permissions';
import ContractCoreSettings, { coreDraft, corePayload, ContractCoreSummary } from './ContractCoreSettings';

const money = (cents) => cents === null ? 'Not specified' : (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const period = (version) => version.effectiveFrom ? `${version.effectiveFrom} through ${version.effectiveThrough || 'ongoing'}` : version.effectiveThrough ? `Initial settings through ${version.effectiveThrough}` : 'Initial settings';

export default function EngineVersions({ document, kind, divisionId, providerId = null, operatorId = null, today, on, onSaved, onSessionExpired, fuelBenchmarks = [], lockStructure = false }) {
  const can = usePermissions(), editable = can('engines.edit') || (lockStructure && can('contracts.edit'));
  const initialDraft = () => ({ effectiveFrom: on >= today ? on : today, reason: '', expectedRevisionId: document.latestRevisionId || null,
    terms: { name: document.name, tuiMode: document.tuiMode, ...(document.agreementId ? { agreementId: document.agreementId } : {}), paymentBasis: document.paymentBasis || '', notes: (document.notes || []).join('\n'), contractReference: document.contractReference || '',
      rules: document.rules || { model: 'review', baseMiles: 5, flatMiles: 8 },
      fuel: document.fuel || { mode: 'off', benchmark: '', threshold: '', comparison: 'gt', mpg: {} }, profileContract: lockStructure,
      tui: tuiDraft(document.tui),
      contractCore: coreDraft(document.contractCore),
      rates: (document.rates || []).map((rate) => ({ label: rate.label, role: rate.role || 'reference', unit: rate.unit, amount: rate.amountCents === null ? '' : (rate.amountCents / 100).toFixed(2) })),
      ...(document.uberStandards ? { uberStandards: document.uberStandards.map(({ label, requirement }) => ({ label, requirement })) } : {}) } });
  const [draft, setDraft] = useState(initialDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isSchedule = kind === 'schedules';
  const selected = document.selectedRevision;
  function startEdit() {
    setError('');
    setDraft(initialDraft());
  }
  const term = (key, value) => setDraft((previous) => ({ ...previous, terms: { ...previous.terms, ...(key === 'tuiMode' && value !== previous.terms.tuiMode ? { agreementId: undefined } : {}), [key]: value } }));
  const rateField = (index, key, value) => term('rates', draft.terms.rates.map((rate, i) => i === index ? { ...rate, [key]: value } : rate));
  async function save(event) {
    event.preventDefault(); if (!editable) return; setError(''); setSaving(true);
    try {
      const result = await api(`/staff/divisions/${encodeURIComponent(divisionId)}/calculation-engine/${isSchedule ? 'engines' : 'agreements'}/${encodeURIComponent(document.id)}/versions`, { method: 'POST', body: JSON.stringify({ ...draft, terms: { ...draft.terms, tui: tuiPayload(draft.terms.tui), contractCore: corePayload(draft.terms.contractCore) }, providerId, ...(operatorId ? { operatorId } : {}) }) });
      onSaved(result.effectiveFrom);
    } catch (failure) {
      if (failure.status === 401) onSessionExpired();
      else setError(failure.message);
    } finally { setSaving(false); }
  }
  return <section className="engine-versions" aria-label="Versions and updates">
    <div className="engine-version-summary"><div><strong>{(providerId || operatorId) && document.inherited ? 'Using division defaults' : selected?.number ? `Version ${selected.number}` : 'Initial settings'}</strong><span>{selected ? period(selected) : 'Ready to configure'}</span></div></div>
    {selected?.handover && <p className="contract-table-note">Carried forward from {selected.handover.operatorName || 'the owner'}’s independent-operator terms. Provider changes are saved separately from the earlier individual terms.</p>}
    {draft && <form className={`engine-editor${lockStructure ? ' engine-profile-editor' : ''}`} onSubmit={save} onInvalidCapture={(event) => { let section = event.target.closest('details'); while (section) { section.open = true; section = section.parentElement?.closest('details'); } }} aria-label={isSchedule ? 'Update Schedule A' : 'Update service agreement'}>
      {!lockStructure && <><h5>{isSchedule ? 'Fill in engine settings' : 'Fill in service terms'}</h5>
      <p>{(providerId || operatorId) ? 'Save a dedicated version for this payee. Their rates stay separate from division defaults.' : 'These settings are the division defaults. Providers can have their own signed-contract terms.'} Choose when the version starts; earlier dates retain their existing terms.</p></>}
      {!editable && <p className="contract-table-note">Your account has view-only access to these terms.</p>}
      <fieldset disabled={saving || !editable}>
        {lockStructure ? <ProfileContractFields draft={draft} setDraft={setDraft} term={term} rateField={rateField} isSchedule={isSchedule} today={today} fuelBenchmarks={fuelBenchmarks} divisionId={divisionId} on={on} onSessionExpired={onSessionExpired} /> : <>
        <div className="engine-edit-grid"><label>Effective from<input type="date" min={today} max="2100-12-31" required value={draft.effectiveFrom} onChange={(event) => setDraft({ ...draft, effectiveFrom: event.target.value })} /></label><label>Name<input required maxLength="160" value={draft.terms.name} onChange={(event) => term('name', event.target.value)} /></label></div>
        <p className="engine-editor-context">Copied from the terms shown for {on}. Any later scheduled version keeps its own start date. A save on an existing start date keeps the earlier copy in history.</p>
        {isSchedule && <>
          <div className="engine-edit-grid"><label>Calculation method<select disabled={lockStructure} aria-label="Calculation method" value={draft.terms.rules.model} onChange={(event) => {
            const model = event.target.value, unit = model === 'distance' ? 'trip' : model;
            setDraft((previous) => ({ ...previous, terms: { ...previous.terms, rules: { ...previous.terms.rules, model }, paymentBasis: model,
              rates: previous.terms.rates.map((rate) => ['core', 'incentive'].includes(rate.role) && model !== 'review' ? { ...rate, unit } : rate) } }));
          }}><option value="hour">Per revenue hour</option><option value="trip">Per completed trip</option><option value="distance">Trip mileage bands</option><option value="online hour">Uber online-hour estimate</option><option value="review">Contract rules need configuration</option></select></label><label>Agreement type<select disabled={lockStructure} aria-label="Agreement type" value={draft.terms.tuiMode} onChange={(event) => term('tuiMode', event.target.value)}><option value="tui">TUI</option><option value="non_tui">Non-TUI</option></select></label></div>
          {draft.terms.tuiMode === 'tui' && <p className="engine-tui-rule">TUI uses actual login/logout inside the scheduled window. Early login and late logout never count. Contract eligibility is checked separately.</p>}
          {draft.terms.rules.model === 'distance' && <div className="engine-edit-grid"><label>Base fare through miles<input type="number" disabled={lockStructure} min="0" max="10000" step="0.01" required value={draft.terms.rules.baseMiles} onChange={(event) => term('rules', { ...draft.terms.rules, baseMiles: Number(event.target.value) })} /></label><label>Middle fare through miles<input type="number" disabled={lockStructure} min="0" max="10000" step="0.01" required value={draft.terms.rules.flatMiles} onChange={(event) => term('rules', { ...draft.terms.rules, flatMiles: Number(event.target.value) })} /></label></div>}
          <div className="engine-edit-rates">{draft.terms.rates.map((rate, index) => <div className="engine-edit-rate" key={index}>
            <label>Rate {index + 1}{lockStructure ? <span className="profile-rate-label">{rate.label}</span> : <input aria-label={`Rate ${index + 1} label`} required maxLength="160" value={rate.label} onChange={(event) => rateField(index, 'label', event.target.value)} />}</label>
            <label>Amount (USD)<input aria-label={`Rate ${index + 1} amount`} inputMode="decimal" pattern="[0-9]{1,6}([.][0-9]{1,2})?" placeholder="Not specified" value={rate.amount} onChange={(event) => rateField(index, 'amount', event.target.value)} /></label>
            <label>Per<input disabled={lockStructure} aria-label={`Rate ${index + 1} unit`} required maxLength="60" value={rate.unit} onChange={(event) => rateField(index, 'unit', event.target.value)} /></label>
            <label>Purpose<select disabled={lockStructure} aria-label={`Rate ${index + 1} purpose`} value={rate.role} onChange={(event) => rateField(index, 'role', event.target.value)}>{[['core', 'Core pay'], ['incentive', 'TUI top-up'], ['middle_band', 'Middle-band fare'], ['excess_mile', 'Excess mileage'], ['fuel', 'Conditional fuel'], ['reference', 'Reference / other term']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <button type="button" aria-label={`Remove rate ${index + 1}`} disabled={lockStructure || draft.terms.rates.length === 1} onClick={() => term('rates', draft.terms.rates.filter((_, i) => i !== index))}>Remove</button>
          </div>)}</div>
          {!lockStructure && <button type="button" disabled={draft.terms.rates.length >= 40} onClick={() => term('rates', [...draft.terms.rates, { label: '', role: 'reference', amount: '', unit: draft.terms.rules.model === 'distance' ? 'trip' : draft.terms.rules.model === 'review' ? 'hour' : draft.terms.rules.model }])}>Add rate</button>}
          <p className="engine-editor-context">{lockStructure ? 'Enter this payee’s amounts. Rate definitions and units follow the selected Schedule A style.' : 'The calculation uses each rate’s purpose, so you can rename labels. Reference / other terms remain outside the calculated subtotal.'}</p>
          <FuelSettings value={draft.terms.fuel} onChange={(value) => term('fuel', value)} benchmarks={fuelBenchmarks} divisionId={divisionId} on={on} onSessionExpired={onSessionExpired} />
          {draft.terms.tuiMode === 'tui' && <TuiSettings value={draft.terms.tui} onChange={(value) => term('tui', value)} rules={draft.terms.rules} rates={draft.terms.rates} />}
          {draft.terms.tuiMode === 'tui' && !draft.terms.uberStandards && draft.terms.rules.model !== 'online hour' && <ContractCoreSettings value={draft.terms.contractCore} onChange={value => term('contractCore', value)} />}
        </>}
        {draft.terms.uberStandards && <details className="engine-edit-standards"><summary>Uber contract requirements</summary><p>Keep the requirements aligned with the applicable contract. Corrections here are saved with this dated version.</p>{draft.terms.uberStandards.map((rule, index) => <label key={index} className="engine-edit-block">{rule.label}<textarea rows="3" required maxLength="1000" value={rule.requirement} onChange={(event) => term('uberStandards', draft.terms.uberStandards.map((row, i) => i === index ? { ...row, requirement: event.target.value } : row))} /></label>)}</details>}
        <label className="engine-edit-block">{isSchedule ? 'Terms / notes' : 'Agreement amendments / terms'}<textarea rows="4" maxLength="4000" value={draft.terms.notes} onChange={(event) => term('notes', event.target.value)} /></label>
        <label className="engine-edit-block">Signed contract reference (optional)<input maxLength="240" placeholder="Add when the signed contract is supplied" value={draft.terms.contractReference} onChange={(event) => term('contractReference', event.target.value)} /></label>
        <p className="engine-editor-context">A reference identifies the contract to review. Saving settings does not mark a contract signed or a payment approved.</p>
        <label className="engine-edit-block">Change note<input required maxLength="500" placeholder="For example: annual rate increase" value={draft.reason} onChange={(event) => setDraft({ ...draft, reason: event.target.value })} /></label>
        </>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="engine-edit-actions"><button className="engine-save" type="submit">{saving ? 'Saving…' : operatorId ? 'Save operator version' : providerId ? 'Save provider version' : 'Save new version'}</button><button type="button" onClick={startEdit}>Reset</button></div>
        {lockStructure && <p className="contract-table-note">Changes apply from the effective date. Earlier versions stay in history.</p>}
      </fieldset>
    </form>}
    {!!document.history?.length && <details className="engine-history"><summary>Version history ({document.history.length})</summary><p>Every saved copy is retained. Choose a date above to review the terms that apply on that date.</p>{[...document.history].reverse().map((version) => <details className="engine-history-entry" key={version.id}><summary>{version.number ? `Version ${version.number}` : 'Initial settings'} · {period(version)}{version.superseded ? ' · Replaced by a later correction' : ''}</summary><p><strong>{version.reason}</strong>{version.createdBy && <> · {version.createdBy.name} · {new Date(version.createdAt).toLocaleString('en-US', { timeZone: 'America/New_York' })} ET</>}</p><p>{version.terms.name} · {version.terms.tuiMode === 'tui' ? 'TUI' : 'Non-TUI'}{version.terms.paymentBasis && ` · ${version.terms.paymentBasis}`}</p>{version.terms.tuiMode === 'tui' && <TuiHistory value={version.terms.tui} />}<ContractCoreSummary value={version.terms.contractCore} />{version.terms.rates && <ul>{version.terms.rates.map((rate, i) => <li key={i}>{rate.label}: {money(rate.amountCents)} / {rate.unit}</li>)}</ul>}{version.terms.notes.map((note, i) => <p key={i}>{note}</p>)}{version.terms.uberStandards && <dl>{version.terms.uberStandards.map((rule, i) => <div key={i}><dt>{rule.label}</dt><dd>{rule.requirement}</dd></div>)}</dl>}</details>)}</details>}
  </section>;
}
