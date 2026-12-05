import { usePermissions } from './Permissions';
import { useEffect, useState } from 'react';
import { api } from './api';
import { Icon } from './ui';
import ContractHoursCheck from './ContractHoursCheck';
import EngineVersions from './EngineVersions';
import './CalculationEngine.css';

const modeLabel = (mode) => mode === 'tui' ? 'TUI' : 'Non-TUI';
const methods = { hour: 'Per revenue hour', trip: 'Per completed trip', distance: 'Trip mileage bands', 'online hour': 'Uber online-hour estimate', review: 'Needs configuration' };

export default function CalculationEngine({ division, view, onViewChange, onSessionExpired, onContracting, initialDocumentId = null }) {
  const can = usePermissions();
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [revision, setRevision] = useState(0);
  const [scheduleId, setScheduleId] = useState(initialDocumentId);
  const [agreementId, setAgreementId] = useState(initialDocumentId);
  const [termsDate, setTermsDate] = useState('');
  const [dateDraft, setDateDraft] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [newEngine, setNewEngine] = useState(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const base = `/staff/divisions/${encodeURIComponent(division.id)}/calculation-engine`;
  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    const query = new URLSearchParams(termsDate ? { on: termsDate } : {});
    api(`${base}${query.toString() ? `?${query}` : ''}`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setState({ data, loading: false, error: '' });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      if (error.status === 401) onSessionExpired();
      else setState((previous) => ({ ...previous, loading: false, error: error.message }));
    });
    return () => controller.abort();
  }, [base, revision, termsDate, onSessionExpired]);
  const data = state.data;
  const schedule = data?.schedules.find((item) => item.id === scheduleId) || data?.schedules.find((item) => item.id === data.activeEngineId) || data?.schedules[0];
  const agreement = data?.agreements.find((item) => item.id === (agreementId || schedule?.agreementId)) || data?.agreements[0];
  function openAgreement(id) { setAgreementId(id); onViewChange('agreements'); }
  function openSchedule(id) { setScheduleId(id); onViewChange('schedules'); }
  function versionSaved(date) { setTermsDate(date); setDateDraft(date); setRevision((value) => value + 1); setSavedNotice(`Version saved from ${date}. Earlier terms and saved statements are preserved.`); }
  const versions = (engine, kind) => <EngineVersions key={`${engine.id}:${data.on}:${revision}`} document={engine} kind={kind} divisionId={division.id} today={data.today} on={data.on} onSaved={versionSaved} onSessionExpired={onSessionExpired} fuelBenchmarks={data.fuelBenchmarks} />;
  async function create(event) {
    event.preventDefault(); setCreating(true); setCreateError('');
    try {
      const result = await api(base + '/engines', { method: 'POST', body: JSON.stringify(newEngine) });
      setNewEngine(null); setScheduleId(result.id); onViewChange('schedules'); versionSaved(result.effectiveFrom);
    } catch (error) { if (error.status === 401) onSessionExpired(); else setCreateError(error.message); }
    finally { setCreating(false); }
  }
  const references = data ? [...data.schedules, ...data.agreements].filter((item) => item.source) : [];
  return <section className="calculation-engine" aria-labelledby="engine-title">
    <header className="engine-heading"><div><span className="section-kicker">RULES & RATES</span><h2 id="engine-title">Calculation Engine</h2><p>Configure shared calculation methods and division defaults.</p></div><button className="refresh-divisions" onClick={() => setRevision((value) => value + 1)} disabled={state.loading}><Icon name="refresh" width="16" height="16" />Refresh engines</button></header>
    <div className="engine-context"><p>Individual provider and independent operator terms are managed in Contracting.</p>{can('contracts.view') && onContracting && <button type="button" onClick={onContracting}>Open profile setup</button>}</div>
    {state.error && <div className="directory-error" role="alert"><p>{state.error}</p><button onClick={() => setRevision((value) => value + 1)}>Try again</button></div>}
    {state.loading && <div className="warehouse-loading" role="status">Loading engine settings...</div>}
    {data && !state.loading && <>
      {savedNotice && <p className="engine-saved-notice" role="status">{savedNotice}</p>}
      <form className="engine-view-date" onSubmit={(event) => { event.preventDefault(); setTermsDate(dateDraft || data.on); setSavedNotice(''); }}><label>View terms for date<input type="date" required min="2026-01-01" max="2100-12-31" value={dateDraft || data.on || ''} onChange={(event) => setDateDraft(event.target.value)} /></label><button type="submit">View</button><button type="button" onClick={() => { setTermsDate(''); setDateDraft(''); setSavedNotice(''); setRevision((value) => value + 1); }}>Today</button><span>Showing {data.on}. Earlier versions stay available.</span></form>
      <div className="engine-section-heading"><div><h3>{view === 'schedules' ? 'Schedule A engines' : 'Service Agreement'}</h3><p>{view === 'schedules' ? 'Choose the payment arrangement to configure.' : 'Fill in the service terms that accompany the matching engine.'}</p></div>{can('engines.edit') && view === 'schedules' && <button className="engine-new-button" onClick={() => { setNewEngine({ name: '', model: division.serviceType === 'uber' ? 'online hour' : 'hour', tuiMode: 'tui', effectiveFrom: data.today }); setCreateError(''); }}>New engine</button>}</div>
      {newEngine && <form className="engine-new-form" onSubmit={create} aria-label="Create engine"><h4>Create a division engine</h4><fieldset disabled={creating}><div className="engine-edit-grid"><label>Engine name<input required maxLength="160" value={newEngine.name} onChange={(event) => setNewEngine({ ...newEngine, name: event.target.value })} /></label><label>New engine method<select aria-label="New engine method" value={newEngine.model} onChange={(event) => setNewEngine({ ...newEngine, model: event.target.value })}>{Object.entries(methods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>New engine TUI<select aria-label="New engine TUI" value={newEngine.tuiMode} onChange={(event) => setNewEngine({ ...newEngine, tuiMode: event.target.value })}><option value="tui">TUI</option><option value="non_tui">Non-TUI</option></select></label><label>New engine effective from<input type="date" required min={data.today} value={newEngine.effectiveFrom} onChange={(event) => setNewEngine({ ...newEngine, effectiveFrom: event.target.value })} /></label></div><p>Start with blank rates. A document is optional.</p>{createError && <p className="form-error" role="alert">{createError}</p>}<div className="engine-edit-actions"><button className="engine-save" type="submit">{creating ? 'Creating...' : 'Create engine'}</button><button type="button" onClick={() => setNewEngine(null)}>Cancel</button></div></fieldset></form>}
      {view === 'schedules' ? schedule ? <div className="engine-layout">
        <div className="engine-options" role="group" aria-label="Schedule A engines">{data.schedules.map((item) => <button key={item.id} className="engine-option" aria-pressed={item.id === schedule.id} onClick={() => setScheduleId(item.id)}><span className={`engine-mode engine-mode-${item.tuiMode}`}>{modeLabel(item.tuiMode)}</span><strong>{item.name}</strong><span>{methods[item.rules?.model] || item.paymentBasis}</span></button>)}</div>
        <article className="engine-detail" aria-label="Schedule A details"><div className="engine-detail-heading"><div><span className="section-kicker">DIVISION ENGINE</span><h4>{schedule.name}</h4></div><span className={`engine-mode engine-mode-${schedule.tuiMode}`}>{modeLabel(schedule.tuiMode)}</span></div>
          <div className="engine-agreement-match"><Icon name="link" width="20" height="20" /><div><span>Matching service agreement</span><strong>{data.agreements.find((item) => item.id === schedule.agreementId)?.name}</strong></div><button onClick={() => openAgreement(schedule.agreementId)}>View agreement</button></div>
          {versions(schedule, 'schedules')}
          {!!schedule.reviewNotes?.length && <details className="engine-reference-notes"><summary>Items to confirm against the signed contract ({schedule.reviewNotes.length})</summary><ul>{schedule.reviewNotes.map((note) => <li key={note}>{note}</li>)}</ul></details>}
        </article></div> : <div className="engine-empty"><h4>No engines configured for this date</h4><p>Create an engine to enter rates and rules for this division.</p></div>
      : <div className="engine-layout"><div className="engine-options" role="group" aria-label="Service agreement settings">{data.agreements.map((item) => <button key={item.id} className="engine-option" aria-pressed={item.id === agreement?.id} onClick={() => setAgreementId(item.id)}><span className={`engine-mode engine-mode-${item.tuiMode}`}>{modeLabel(item.tuiMode)}</span><strong>{item.name}</strong><span>{item.scheduleIds.length} matching engines</span></button>)}</div>
        {agreement && <article className="engine-detail" aria-label="Service agreement details"><div className="engine-detail-heading"><div><span className="section-kicker">SERVICE TERMS</span><h4>{agreement.name}</h4></div><span className={`engine-mode engine-mode-${agreement.tuiMode}`}>{modeLabel(agreement.tuiMode)}</span></div>{versions(agreement, 'agreements')}<div className="engine-linked-schedules"><h5>Matching Schedule A engines</h5>{agreement.scheduleIds.map((id) => <button key={id} onClick={() => openSchedule(id)}><Icon name="calculator" width="18" height="18" /><span>{data.schedules.find((item) => item.id === id)?.name}</span><span>Configure engine</span></button>)}</div></article>}</div>}
      {references.length > 0 && <details className="engine-references"><summary>Reference documents ({references.length})</summary><p>Supporting documents are separate from engine settings. Use references to fill the editable rates and service terms.</p><div>{references.map((item) => <a key={item.id} href={`${item.source.url}#page=${item.source.startPage}`} target="_blank" rel="noreferrer"><Icon name="document" width="17" height="17" /><span>{item.name}<small>{item.source.filename}</small></span><span className="sr-only"> (opens in a new tab)</span></a>)}</div></details>}
      <ContractHoursCheck divisionId={division.id} serviceType={division.serviceType} onSessionExpired={onSessionExpired} />
    </>}
  </section>;
}
