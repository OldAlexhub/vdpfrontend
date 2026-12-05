import { usePermissions } from './Permissions';
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { Icon } from './ui';
import StatementDocument, { statementDate } from './StatementDocument';
import useStatement from './useStatement';
import './Statements.css';

const selectionKey = (divisionId) => `compass-finance.statement-selection.${divisionId}`;
const defaultSelection = { providerId: '', payeeType: 'provider', cycleId: '', scheduleId: '', year: '' };
function rememberedSelection(divisionId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(selectionKey(divisionId)));
    return Object.fromEntries(Object.keys(defaultSelection).map((key) => [key, typeof saved?.[key] === 'string' && saved[key].length < 151 ? saved[key] : defaultSelection[key]]));
  } catch { return defaultSelection; }
}

export default function Statements(props) { return <StatementWorkspace key={props.division.id} {...props} />; }

function StatementWorkspace({ division, onSessionExpired }) {
  const can = usePermissions();
  const base = `/staff/divisions/${encodeURIComponent(division.id)}`;
  const [selection, setSelection] = useState(() => rememberedSelection(division.id));
  const { providerId, payeeType, cycleId, scheduleId, year } = selection;
  const [options, setOptions] = useState(null);
  const [saved, setSaved] = useState([]);
  const [savedId, setSavedId] = useState('');
  const [providerView, setProviderView] = useState(false);
  const [saving, setSaving] = useState(false);
  const [optionsError, setOptionsError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const pause = useRef(false), mounted = useRef(true), errorHandler = useRef(onSessionExpired);
  errorHandler.current = onSessionExpired;
  const ready = !!options && !!providerId && !!cycleId && options.recipients.some((row) => row.id === providerId && row.type === payeeType) && options.cycles.some((row) => row.id === cycleId);
  const current = useStatement({ base, providerId, payeeType, cycleId, scheduleId, savedId, ready, pause, onSessionExpired });
  const statement = current.data;
  const savedMatch = !savedId && statement && saved.find((row) => row.contentHash === statement.contentHash);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    // Remember choices only, never statement contents or authentication data.
    try { sessionStorage.setItem(selectionKey(division.id), JSON.stringify(selection)); } catch { /* Browser storage may be disabled. */ }
  }, [division.id, selection]);
  useEffect(() => {
    const controller = new AbortController();
    setOptions(null); setOptionsError('');
    api(`${base}/statement-options${year ? `?year=${encodeURIComponent(year)}` : ''}`, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      const recipients = data.payees || data.providers.map((row) => ({ ...row, type: 'provider', key: `provider:${row.id}` }));
      setOptions({ ...data, recipients });
      setSelection((previous) => ({ ...previous,
        providerId: recipients.some((row) => row.id === previous.providerId && row.type === previous.payeeType) ? previous.providerId : (recipients.find((row) => row.hasTripData) || recipients[0])?.id || '',
        payeeType: recipients.some((row) => row.id === previous.providerId && row.type === previous.payeeType) ? previous.payeeType : (recipients.find((row) => row.hasTripData) || recipients[0])?.type || 'provider',
        cycleId: data.cycles.some((row) => row.id === previous.cycleId) ? previous.cycleId : data.cycles.at(-1)?.id || '',
        scheduleId: data.schedules.some((row) => row.id === previous.scheduleId) ? previous.scheduleId : data.schedules.length === 1 ? data.schedules[0].id : '',
      }));
    }).catch((error) => {
      if (controller.signal.aborted) return;
      if (error.status === 401) errorHandler.current?.(); else setOptionsError(error.message);
    });
    return () => controller.abort();
  }, [base, year, reload]);
  useEffect(() => {
    const controller = new AbortController(); setHistoryError('');
    api(`${base}/statements`, { signal: controller.signal }).then((data) => { if (!controller.signal.aborted) setSaved(data.statements); }).catch((error) => {
      if (controller.signal.aborted) return;
      if (error.status === 401) errorHandler.current?.(); else setHistoryError(error.message);
    });
    return () => controller.abort();
  }, [base, reload]);
  useEffect(() => {
    document.body.classList.toggle('statement-provider-view', providerView);
    return () => document.body.classList.remove('statement-provider-view');
  }, [providerView]);

  function choose(key, value) {
    setSelection((previous) => ({ ...previous, [key]: value }));
    setSavedId(''); setNotice(''); setSaveError('');
  }
  async function save() {
    if (!statement || savedId || current.loading || current.error || pause.current) return;
    pause.current = true; setSaving(true); setSaveError(''); setNotice('');
    try {
      const data = await api(`${base}/statements`, { method: 'POST', body: JSON.stringify({ providerId, ...(payeeType === 'operator' ? { payeeType } : {}), cycleId, scheduleId, previewToken: statement.contentHash }) });
      if (mounted.current) {
        setSaved((rows) => [data, ...rows.filter((row) => row.id !== data.id)]);
        setNotice(`Draft v${data.version} saved. The current statement will keep updating automatically.`);
      }
    } catch (error) {
      if (!mounted.current) return;
      if (error.status === 401) errorHandler.current?.();
      else if (error.status === 409) {
        setNotice('The data changed while saving. The statement is updating automatically; review the latest amounts before saving.');
        current.refresh();
      } else setSaveError(error.message);
    } finally { pause.current = false; if (mounted.current) setSaving(false); }
  }
  function open(id) { setSavedId(id); setNotice(''); setSaveError(''); }
  const checkedTime = current.checkedAt?.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', second: '2-digit' });

  return <section className="statements-workspace" aria-label="Provider statements">
    {!providerView && <><header className="statements-heading"><div><span className="section-kicker">THE COMPLETE PICTURE</span><h2>Statements</h2><p>Choose a statement recipient and cycle. Your statement stays up to date automatically.</p></div><span className="statement-draft">Draft workspace</span></header>
    {!savedId && <form className="statement-builder" onSubmit={(event) => event.preventDefault()}><fieldset disabled={saving || !options}><legend>Current statement</legend><div className="statement-builder-fields">
      <label>{options?.payees ? 'Statement recipient' : 'Provider'}<select aria-label={options?.payees ? 'Statement recipient' : 'Provider'} value={providerId ? (options?.payees ? `${payeeType}:${providerId}` : providerId) : ''} onChange={(event) => { const [type, id] = options?.payees ? event.target.value.split(':') : ['provider', event.target.value]; setSelection((previous) => ({ ...previous, providerId: id || '', payeeType: type || 'provider' })); setSavedId(''); setNotice(''); setSaveError(''); }}><option value="">Choose a recipient</option>{options?.recipients.map((recipient) => <option key={recipient.key} value={options.payees ? recipient.key : recipient.id}>{recipient.name}{recipient.type === 'operator' ? ' / Individual operator' : ''}{!recipient.hasTripData ? ' / Inactive' : ''}{recipient.contractStatus?.attention ? ' / Contract data needed' : ''}</option>)}</select></label>
      <label>Year<select aria-label="Year" value={year || options?.asOf.slice(0, 4) || ''} onChange={(event) => choose('year', event.target.value)}>{options ? Array.from({ length: Number(options.asOf.slice(0, 4)) - 2025 }, (_, index) => String(2026 + index)).map((value) => <option key={value}>{value}</option>) : <option>Loading...</option>}</select></label>
      <label>Pay cycle<select aria-label="Pay cycle" value={cycleId} onChange={(event) => choose('cycleId', event.target.value)}><option value="">Choose a completed cycle</option>{options?.cycles.slice().reverse().map((cycle) => <option key={cycle.id} value={cycle.id}>{statementDate(cycle.startDate)} – {statementDate(cycle.endDate)}</option>)}</select></label>
      <label>Fallback engine<select aria-label="Fallback engine" value={scheduleId} onChange={(event) => choose('scheduleId', event.target.value)}><option value="">Use payee settings / sole division engine</option>{options?.schedules.map((schedule) => <option key={schedule.id} value={schedule.id}>{schedule.name}</option>)}</select></label>
    </div><div className="statement-builder-bottom"><p>Payee settings apply automatically. The fallback engine covers dates without individual settings. Big Star division groups are paid through separate operator statements.</p><span className="statement-auto-status">Automatic updates on</span></div></fieldset></form>}
    {options && !options.cycles.length && !savedId && <p className="statement-notice">No completed pay cycles are available in this year within the reporting history.</p>}
    <details className="statement-saved"><summary>Saved statements <span>{saved.length}</span></summary><p>Saved versions preserve the figures from the time they were saved.</p>{saved.length ? <div className="statement-saved-list">{saved.map((row) => <button type="button" key={row.id} disabled={saving} onClick={() => open(row.id)}><strong>{row.provider.name}</strong><span>{statementDate(row.cycle.startDate)} – {statementDate(row.cycle.endDate)}</span><span>Draft v{row.version}</span><Icon name="document" width="18" height="18" /></button>)}</div> : <p>No saved statements yet. Save a draft whenever you want to keep a version.</p>}</details></>}
    {(optionsError || historyError) && !providerView && <div className="form-error" role="alert">{optionsError || historyError} <button type="button" disabled={saving} onClick={() => setReload((value) => value + 1)}>Try again</button></div>}
    {current.error && <div className="form-error" role="alert">{current.error} {statement && !savedId ? 'Showing the last calculated values. Updates will retry automatically.' : !savedId ? 'Updates will retry automatically.' : ''} <button type="button" onClick={current.refresh}>Try again</button></div>}
    {saveError && <div className="form-error" role="alert">{saveError}</div>}
    {notice && !providerView && <p className="statement-notice" role="status">{notice}</p>}
    {savedId && <div className="statement-history-bar"><span>Saved version · preserved figures</span><button type="button" onClick={() => { setSavedId(''); setNotice(''); }}>Back to current statement</button></div>}
    {!statement && (current.loading || (!options && !optionsError && !savedId)) && <div className="statement-loading" role="status"><Icon name="refresh" width="20" height="20" />{savedId ? 'Opening saved statement...' : 'Calculating statement automatically...'}</div>}
    {statement ? <div className="statement-preview"><div className="statement-actions"><span aria-live="polite">{savedId ? `Saved draft · Version ${statement.version}` : current.loading ? 'Updating automatically...' : current.error ? `Last calculated ${checkedTime} ET` : `Current statement · Updated ${checkedTime} ET`}</span><div>
      {can('statements.edit') && !providerView && !savedId && <button className="statement-primary" type="button" disabled={saving || current.loading || !!current.error || !!savedMatch} onClick={save}>{saving ? 'Saving...' : savedMatch ? `Saved as v${savedMatch.version}` : 'Save draft'}</button>}
      <button type="button" disabled={saving} onClick={() => setProviderView(!providerView)}>{providerView ? 'Back to staff view' : statement?.payee?.type === 'operator' ? 'Recipient view' : 'Provider view'}</button>
      <button type="button" disabled={saving || current.loading} onClick={() => window.print()}><Icon name="document" width="16" height="16" />Print / Save PDF</button>
    </div></div><StatementDocument statement={statement} showReview={!providerView} /></div> : !current.loading && options && <div className="statement-placeholder"><Icon name="document" width="34" height="34" /><h3>A clear statement for every payee.</h3><p>Select a recipient and completed pay cycle. The statement calculates automatically.</p></div>}
  </section>;
}
