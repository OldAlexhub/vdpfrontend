import { dartServices, groupDartRows } from './dartPrograms';
import ReopenStatement from './ReopenStatement';
import StatementAdjustmentEditor from './StatementAdjustmentEditor';
import StatementGaps from './StatementGaps';
import StatementIssues from './StatementIssues';
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { usePermissions } from './Permissions';
import StatementDocument, { statementDate, statementMoney } from './StatementDocument';
import StatementQuestions from './StatementQuestions';
import './Statements.css';
import './StatementWorkflow.css';
import { TicketUpload, StandbyReview } from './LynxStatements';
import HolidayCalculation from './HolidayCalculation';

const labels = { needs_refresh: 'Calculation changed', needs_data: 'Needs data', ready: 'Ready for review', reviewed: 'Reviewed', released: 'With provider' };
const statusLabel = (row, division) => row.readyForPayment ? 'Ready for payment' : division.code === 'DIV_13' && row.status === 'needs_data' && row.readiness.gaps.length
  && row.readiness.gaps.every(gap => gap.code === 'tui_attendance' && gap.records?.length && gap.records.every(record => record.issueKind === 'pivit_timing_import'))
  ? 'Awaiting Pivit refresh' : labels[row.status];
const memoryKey = divisionId => `compass-finance.vdp-queue.${divisionId}`;
const remembered = id => { try { return JSON.parse(sessionStorage.getItem(memoryKey(id))) || {}; } catch { return {}; } };
const approvalLabel = row => row.release?.recall?.approvalId ? 'Reopened for correction' : row.release?.recall ? 'Pulled back from provider' : row.release?.approval ? row.release.approval.method === 'automatic' ? 'Auto-approved' : 'Provider approved' : row.release?.current ? 'Awaiting provider' : row.release ? 'Earlier version released' : 'Not released';
const transitionLabel = row => row.payeeTransition ? `${row.payeeTransition.operatorName} → ${row.payeeTransition.providerName} · from ${statementDate(row.payeeTransition.effectiveFrom)}` : '';
const recipientLink = row => transitionLabel(row) || (row.relatedOperator ? `Linked operator: ${row.relatedOperator.name}` : '');
const syncResult = run => run.errors.length ? 'Sync finished with errors. Previous VDPs were retained where data could not be refreshed.'
  : run.changed ? `Sync complete. ${run.changed === 1 ? '1 VDP updated' : `${run.changed} VDPs updated`}.`
    : 'Sync complete. No changes found in the warehouse.';
const holidayResult = run => run.errors.length ? 'Holiday calculation finished with errors. Previous VDPs were retained where recalculation failed.'
  : run.total === 0 ? 'Holiday dates saved. No statements with reported service were found for this cycle.'
    : run.holidayResults ? `Holiday calculation complete. ${run.changed || 0} VDP${run.changed === 1 ? '' : 's'} updated; ${run.unchanged || 0} unchanged. ${run.holidayResults.reduced} with holiday-hour reductions.${run.holidayResults.pending ? ` ${run.holidayResults.pending} still need holiday inputs; check Items to resolve.` : ''}`
      : 'Holiday calculation finished. Check Holiday hours and Adjusted target in the weekly table.';
const runProgress = run => run?.queued ? (run.kind === 'holiday' ? 'Holiday calculation queued behind the current calculation…' : 'Sync queued…')
  : run?.kind === 'holiday' ? run.phase === 'preparing' ? 'Loading stored cycle data…'
    : `Calculating holidays ${run.processed} / ${run.total}${run.currentPayee ? ` · ${run.currentPayee}` : ''}…`
    : run?.phase === 'preparing' ? 'Loading Compass service and trips…'
    : run?.phase === 'assignments' ? 'Checking Compass standby assignments…'
    : run?.phase === 'calculating' && run.total ? `Calculating ${run.processed} / ${run.total}…`
    : run?.phase === 'pivit' ? 'Refreshing Pivit…' : run?.refreshing ? 'Syncing data…' : `Calculating ${run?.processed || 0} / ${run?.total || 0}…`;

const count = value => value.toLocaleString('en-US');
function CompassTotals({ rows, combined }) {
  const reported = rows.filter(row => Number.isFinite(row.performance?.completedTrips));
  if (!rows.length) return null;
  const trips = reported.reduce((sum,row) => sum + row.performance.completedTrips, 0);
  const partial = reported.length < rows.length || reported.some(row => row.performance.partialTrips);
  return <div className="vdp-trip-total">
    <strong>{reported.length ? `${count(trips)} completed trips` : 'Trip counts pending'}</strong>
    <small>Compass · {count(rows.length)} {combined ? (rows.length === 1 ? 'service record' : 'service records') : rows.length === 1 ? 'recipient' : 'recipients'} shown{reported.length > 0 && partial ? ' · Partial coverage' : ''}</small>
  </div>;
}

function CompassCells({ performance: p }) {
  return <>
    <td><strong>{Number.isFinite(p?.completedTrips) ? count(p.completedTrips) : '—'}</strong>
      {p?.partialTrips && <small>{p.completedTrips == null ? 'Pending' : 'Partial'}</small>}</td>
    <td>{Number.isFinite(p?.revenueHours) ? p.revenueHours.toFixed(2) : '—'}
      {p?.partialHours && p.revenueHours != null && <small>Partial</small>}</td>
    <td>{Number.isFinite(p?.otpPct) ? (p.otpPct * 100).toFixed(1) + '%' : '—'}
      {p?.partialOtp && p.otpPct != null && <small>Partial</small>}</td>
  </>;
}

// Initialize only a missing cycle, once per authorized service. A queue read
// never refreshes saved VDPs or grants permission to review or release one.
async function loadCycle(base, cycleId, signal, initialize, requested) {
  const data = await api(base + '/statement-queue?' + new URLSearchParams({ cycleId }), { signal });
  const key = base + ':' + cycleId;
  if (!signal.aborted && initialize && !data.run && !data.rows.length && !requested.has(key)) {
    requested.add(key);
    const result = await api(base + '/statement-runs', { method:'POST', signal,
      body:JSON.stringify({ cycleId, refresh:false }) });
    if (!result.run?.id) throw new Error('Cannot start the draft calculation. Try Sync now.');
    data.run = result.run;
  }
  return data;
}



export default function StatementQueue({ division, divisions = [], initialSelection, onStatementService, onSessionExpired, onResolve }) {
  const serviceName = dartServices[division.code];
  const sibling = serviceName && division.serviceType === 'standard' && onStatementService && divisions.find(item =>
    item.code !== division.code && dartServices[item.code] && item.serviceType === 'standard');
  const siblingBase = sibling ? '/staff/divisions/' + encodeURIComponent(sibling.id) : '';
  const [other, setOther] = useState(null);
  const [eligibility, setEligibility] = useState(null);
  const serviceQueue = division.code === 'DIV_6' || (division.serviceType === 'standard' && division.code !== 'DIV_13');
  const can = usePermissions(), base = `/staff/divisions/${encodeURIComponent(division.id)}`;
  const [selection, setSelection] = useState(() => {
    if (initialSelection) return initialSelection;
    const previous = remembered(division.id);
    return sibling ? { year: previous.year, cycleId: previous.cycleId } : previous;
  });
  const [options, setOptions] = useState(null), [queue, setQueue] = useState(null), [tab, setTab] = useState(selection.tab === 'questions' ? 'questions' : selection.showIssues ? 'issues' : selection.finalized ? 'finalized' : 'vdps');
  const [selected, setSelected] = useState([]), [document, setDocument] = useState(null), [documentError, setDocumentError] = useState('');
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState('all'), [search, setSearch] = useState('');
  const [history, setHistory] = useState([]), [historyId, setHistoryId] = useState('');
  const [syncRequest, setSyncRequest] = useState(null);
  const [refreshError, setRefreshError] = useState('');
  const [ticketsOpen,setTicketsOpen] = useState(false);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const canGenerate = can('statements.edit') || can('statements.review');
  const { cycleId = '', year = '', payeeKey = '' } = selection;
  const requestedCycles = useRef(new Set());
  const requestError = useRef(onSessionExpired); requestError.current = onSessionExpired;
  const programKey = sibling ? base + ':' + sibling.id : '';
  useEffect(() => {
    if (!programKey) { setEligibility(null); return; }
    const controller = new AbortController();
    api(base + '/statement-dart-providers', { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setEligibility({ key: programKey, providers: new Set(data.providers) });
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error.status === 401) requestError.current?.();
      setEligibility({ key: programKey, failed: true });
    });
    return () => controller.abort();
  }, [base, programKey, revision]);
  const initializeCycle = serviceQueue && canGenerate && tab === 'vdps'
    && !!options?.cycles.some(cycle => cycle.id === cycleId);
  const activeCycle = useRef(''); activeCycle.current = `${base}:${cycleId}`;
  useEffect(() => { try { sessionStorage.setItem(memoryKey(division.id), JSON.stringify({ ...selection, tab, showIssues: tab === 'issues', finalized: tab === 'finalized' })); } catch { /* Optional selector memory. */ } }, [selection, division.id, tab]);
  useEffect(() => {
    const controller = new AbortController(); setOptions(null);
    api(`${base}/statement-options?${new URLSearchParams({ view: 'queue', ...(year ? { year } : {}) })}`, { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setOptions(data); setSelection(previous => ({ ...previous, cycleId: data.cycles.some(row => row.id === previous.cycleId) ? previous.cycleId : data.cycles.at(-1)?.id || '' }));
    }).catch(failure => { if (!controller.signal.aborted) { if (failure.status === 401) requestError.current?.(); else setError(failure.message); } });
    return () => controller.abort();
  }, [base, year]);
  useEffect(() => { setQueue(null); setSelected([]); setNotice(''); setRefreshError(''); setSyncRequest(null); setHolidayOpen(false); setTicketsOpen(false); }, [base, cycleId]);
  useEffect(() => {
    if (!/^VDP-\d{4}-\d{2}-\d{2}$/.test(cycleId)) return;
    let disposed = false, timer, inFlight = false;
    const controller = new AbortController(); setError('');
    async function load() {
      if (disposed || inFlight) return;
      inFlight = true;
      try {
        const data = await loadCycle(base, cycleId, controller.signal, initializeCycle, requestedCycles.current);
        if (!disposed) { setQueue(data); setError(''); timer = setTimeout(load, data.run?.running ? 1500 : 60000); }
      } catch (failure) { if (!disposed) { if (failure.status === 401) requestError.current?.(); else { setError(failure.message); timer = setTimeout(load, 10000); } } }
      finally { inFlight = false; }
    }
    void load();
    const onFocus = () => { if (window.document.visibilityState !== 'hidden') { clearTimeout(timer); load(); } };
    window.addEventListener('focus', onFocus);
    return () => { disposed = true; clearTimeout(timer); controller.abort(); window.removeEventListener('focus', onFocus); };
  }, [base, cycleId, revision, initializeCycle]);
  useEffect(() => {
    if (!syncRequest || syncRequest.base !== base || syncRequest.cycleId !== cycleId || !queue) return;
    if (!queue.run) {
      setRefreshError(syncRequest.single ? 'Sync was interrupted. Sync again to update this VDP.' : 'Sync was interrupted. Please refresh this cycle again.');
      setSyncRequest(null); return;
    }
    const result = queue.run.id === syncRequest.id ? queue.run : queue.run.completed?.find(run => run.id === syncRequest.id);
    if (!result) {
      if (!queue.run.running) { setRefreshError('Refresh could not be confirmed. Please try again.'); setSyncRequest(null); }
      return;
    }
    if (result.running) return;
    setNotice(syncRequest.kind === 'holiday' ? holidayResult(result) : syncRequest.kind === 'hours'
      ? result.errors.length ? 'Hours correction saved. Recalculation needs attention.' : 'Contracted hours updated.' : syncResult(result));
    setSyncRequest(null);
  }, [base, cycleId, queue, syncRequest]);
  // The companion list is read-only. Opening a row switches the entire
  // workspace so reviews, history and resolution links use its owning service.
  const finalized = tab === 'finalized';
  // Let the first service finish its initial calculation before starting
  // another one. Already published rows can be read immediately.
  const initializeOther = initializeCycle && !!queue && !queue.run?.running && !payeeKey;
  const companionKey = siblingBase && cycleId && (tab === 'vdps' || finalized) ? siblingBase + ':' + cycleId : '';
  useEffect(() => {
    if (!companionKey) { setOther(null); return; }
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const data = await loadCycle(siblingBase, cycleId, controller.signal, initializeOther, requestedCycles.current);
        if (controller.signal.aborted) return;
        setOther({ key: companionKey, ...data });
        timer = setTimeout(load, data.run?.running ? 2000 : 60000);
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure.status === 401) requestError.current?.();
        setOther({ key: companionKey, failed: true });
        timer = setTimeout(load, 15000);
      }
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [siblingBase, companionKey, cycleId, revision, initializeOther]);
  const otherQueue = sibling && other?.key === companionKey ? other : null;
  const switchService = row => onStatementService(sibling.id, {
    year, cycleId, payeeKey: row ? row.payee.type + ':' + row.payee.id : '',
    finalized, showIssues: tab === 'issues', tab,
  });
  const rows = (queue?.rows || []).filter(row => !!row.readyForPayment === finalized);
  const canPush = !finalized && can('statements.release');
  function lynxSaved(result) {
    setTicketsOpen(false);
    setNotice('Saved. Recalculating current drafts…');
    setSyncRequest({ base, cycleId, id:result.run.id, kind:result.run.kind });
    setQueue(previous => previous ? { ...previous, run:result.run } : previous);
    setRevision(value => value+1);
  }
  function changeTab(next) {
    if (tab === next) return;
    setHistoryId(''); setSelected([]); setSearch(''); setFilter('all'); setHolidayOpen(false);
    setSelection(previous => ({ ...previous, payeeKey:'' }));
    setTab(next);
  }
  const current = (tab === 'vdps' || finalized) && rows.find(row => `${row.payee.type}:${row.payee.id}` === payeeKey);
  useEffect(() => { setHistoryId(''); setHistory([]); }, [cycleId, payeeKey]);
  useEffect(() => {
    if (!current?.id) return;
    const controller = new AbortController();
    const [payeeType, payeeId] = payeeKey.split(':');
    api(base + '/statements?' + new URLSearchParams({ cycleId, payeeId, payeeType }), { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setHistory(data.statements.filter(row => row.cycle.id === cycleId && `${row.payee?.type || 'provider'}:${row.payee?.id || row.provider.id}` === payeeKey));
    }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [base, current?.id, current?.contentHash, cycleId, payeeKey]);
  const showingHistory = !!historyId && historyId !== current?.id;
  useEffect(() => {
    setDocument(null); setDocumentError('');
    if (!current?.id) return;
    const controller = new AbortController();
    api(`${base}/statements/${historyId || current.id}`, { signal: controller.signal }).then(data => { if (!controller.signal.aborted) setDocument(data); }).catch(failure => { if (!controller.signal.aborted) setDocumentError(failure.message); });
    return () => controller.abort();
  }, [base, current?.id, current?.contentHash, current?.release?.id, current?.release?.recall?.id, historyId]);
  const pushable = row => row.status === 'reviewed' && row.portalAvailable && !row.release?.current;
  const eligible = rows.filter(pushable), checked = eligible.filter(row => selected.includes(row.id));
  const matches = row => {
    const service = row.companion ? dartServices[sibling.code] : serviceName;
    return [row.payee.name, recipientLink(row), service].join(' ').toLowerCase().includes(search.toLowerCase().trim());
  };
  const visible = row => matches(row) && (filter === 'all' || (filter === 'questions' ? row.questionCount > 0 : row.status === filter));
  const companionRows = (otherQueue?.rows || []).filter(row => !!row.readyForPayment === finalized).map(row => ({ ...row, companion: true })).filter(visible);
  const visibleRows = [...rows.filter(visible), ...companionRows];
  const verified = programKey && eligibility?.key === programKey && eligibility.providers;
  const filtered = verified ? groupDartRows(visibleRows, verified) : visibleRows;
  const pendingRows = serviceQueue && tab === 'vdps' && filter === 'all' ? [
    ...(queue?.pending || []), ...(otherQueue?.pending || []).map(row => ({ ...row, companion: true })),
  ].filter(matches) : [];
  const pending = verified ? groupDartRows(pendingRows, verified) : pendingRows;
  async function perform(action, success) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); setNotice(success); setSelected([]); }
    catch (failure) { if (failure.status === 401) requestError.current?.(); else setError(failure.message); }
    finally { setBusy(false); setRevision(value => value + 1); }
  }
  const review = row => perform(() => api(base + '/statement-reviews', { method: 'POST', body: JSON.stringify({ statementId: row.id, contentHash: row.contentHash }) }), 'Accounting review saved for this exact version.');
  const push = entries => perform(() => api(base + '/statement-releases', { method: 'POST', body: JSON.stringify({ entries: entries.map(row => ({ statementId: row.id, reviewId: row.review.id })) }) }), `${entries.length} VDP${entries.length === 1 ? '' : 's'} pushed to provider portals.`);
  const recall = row => perform(() => api(`${base}/statement-releases/${row.release.id}/recall`, { method: 'POST', body: '{}' }), 'VDP pulled back from the provider portal.');
  function reopen(row, reason) {
    const cycle = activeCycle.current;
    return perform(async () => {
      await api(base + '/statement-releases/' + encodeURIComponent(row.release.id) + '/reopen', {
        method:'POST', body:JSON.stringify({ approvalId:row.release.approval.id, reason }),
      });
      if (activeCycle.current === cycle) {
        setTab('vdps'); setHistoryId(''); setSearch(''); setFilter('all');
        setSelection(previous => ({ ...previous, payeeKey:'provider:' + row.payee.id }));
      }
    }, 'VDP reopened. Review the draft and push it again after corrections.');
  }
  async function refreshSource(cycle = cycleId, statementId) {
    if (tab !== 'issues') setTab('vdps');
    setRefreshError('');
    setSelection(previous => ({ ...previous, cycleId: cycle, year: previous.cycleId === cycle ? previous.year : cycle.slice(4, 8) }));
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api(base + '/statement-runs', { method: 'POST', body: JSON.stringify({ cycleId: cycle, refresh: true, ...(statementId ? { statementId } : {}) }) });
      if (!result.run?.id) throw new Error('The sync could not be confirmed. Please try again.');
      if (activeCycle.current === `${base}:${cycle}`) {
        setSyncRequest({ base, cycleId: cycle, id: result.run.id, single: !!statementId });
        if (result.run) setQueue(previous => previous ? { ...previous, run: result.run } : previous);
        setHistoryId('');
      }
    } catch (failure) {
      if (failure.status === 401) requestError.current?.();
      else if (activeCycle.current === `${base}:${cycle}`) setRefreshError(failure.message);
    }
    finally { setBusy(false); setRevision(value => value + 1); }
  }
  async function saveAdjustment(input) {
    setBusy(true); setNotice('');
    try {
      await api(base + '/statement-adjustments', { method:'POST', body:JSON.stringify({
        ...input, statementId:document.id, contentHash:document.contentHash,
      }) });
      if (activeCycle.current === base + ':' + cycleId) {
        setSelected([]);
        setNotice(input.kind === 'void' ? 'Adjustment voided. Review the updated draft.' : 'Adjustment saved. Review the updated draft.');
      }
    } catch (failure) {
      if (failure.status === 401) requestError.current?.();
      throw failure;
    } finally { setBusy(false); setRevision(value => value + 1); }
  }
  async function correctHours(input) {
    const result = await api(`${base}/statement-hours-corrections`, {
      method: 'POST', body: JSON.stringify({ ...input, statementId: document.id, contentHash: document.contentHash }),
    }).catch(failure => { if (failure.status === 401) requestError.current?.(); throw failure; });
    setNotice('Hours correction saved. Recalculating this VDP.');
    setSyncRequest({ base, cycleId, id: result.run.id, kind: 'hours' });
    setQueue(previous => previous ? { ...previous, run: result.run } : previous);
    setRevision(value => value + 1);
  }
  const syncing = !!(syncRequest?.base === base && syncRequest?.cycleId === cycleId) || !!(queue?.run?.running && (serviceQueue || queue.run.refreshing || ['holiday', 'hours'].includes(queue.run.kind)));
  const routeTo = (destination, record) => onResolve?.({ destination, payee: current.payee, cycle: current.cycle, ...(record ? { record } : {}) });
  return <section className="vdp-workspace" aria-label="VDP accounting workspace">
    <header className="vdp-heading"><div><h2>Statements</h2></div></header>
    {sibling && <div className="vdp-toolbar">
      <strong>Active service · {serviceName}</strong>
      <button disabled={busy} onClick={() => switchService()}>Switch to {dartServices[sibling.code]}</button>
      <small>Sync and accounting actions apply to {serviceName}. Open a VDP to work in its service.</small>
    </div>}
    {sibling && !current && eligibility?.key === programKey && eligibility.failed &&
      <p role="status">Warehouse eligibility is unavailable. ADA and GoLink are listed separately.</p>}
    {sibling && companionKey && !current && (!otherQueue || otherQueue.failed) && <p role="status">
      {otherQueue?.failed ? dartServices[sibling.code] + ' queue unavailable. Retrying…' : 'Loading ' + dartServices[sibling.code] + '…'}
    </p>}
    <div className="vdp-tabs" role="group" aria-label="Statement workspace sections">
      <button aria-pressed={tab === 'vdps'} onClick={() => changeTab('vdps')}>VDPs</button>
      <button aria-pressed={finalized} onClick={() => changeTab('finalized')}>Finalized</button>
      <button aria-pressed={tab === 'issues'} onClick={() => changeTab('issues')}>Issues</button>
      <button aria-pressed={tab === 'questions'} onClick={() => changeTab('questions')}>Provider questions</button>
    </div>
    {sibling && !current && (otherQueue?.run?.running || !!otherQueue?.run?.errors?.length) && <p role="status">
      {dartServices[sibling.code]} · {otherQueue.run.running ? runProgress(otherQueue.run) : 'Some calculations need attention. Switch services to see details.'}
    </p>}
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="statement-notice" role="status">{notice}</p>}
    {refreshError && <p className="form-error" role="alert">{refreshError}</p>}
    {tab === 'questions' ? <StatementQuestions base={base} canReply={can('statements.respond')} onRefreshCycle={canGenerate ? refreshSource : null} onSessionExpired={onSessionExpired} /> : <>
      <div className="vdp-toolbar"><label>Year<select value={year || options?.asOf.slice(0, 4) || ''} onChange={event => setSelection({ year: event.target.value, cycleId: '', payeeKey: '' })}>{options ? Array.from({ length: Number(options.asOf.slice(0, 4)) - 2025 }, (_, index) => String(2026 + index)).map(value => <option key={value}>{value}</option>) : <option>Loading…</option>}</select></label>
        <label>Pay cycle<select value={cycleId} onChange={event => setSelection(previous => ({ ...previous, cycleId: event.target.value, payeeKey: '' }))}><option value="">Choose a completed cycle</option>{options?.cycles.slice().reverse().map(row => <option key={row.id} value={row.id}>{statementDate(row.startDate)} – {statementDate(row.endDate)}</option>)}</select></label>
        {canGenerate && tab === 'issues' && <button className="statement-primary" disabled={busy || !cycleId || syncing || queue?.run?.running} onClick={() => refreshSource()}>{syncing || busy ? 'Refreshing…' : 'Refresh data'}</button>}
        {canGenerate && tab === 'vdps' && !current && <button disabled={busy || !cycleId || syncing} onClick={() => refreshSource()}>{syncing ? 'Syncing…' : 'Sync now'}</button>}
        {canGenerate && tab === 'vdps' && division.code === 'DIV_6' && <button disabled={busy || syncing || !options?.cycles.some(c => c.id === cycleId)} onClick={() => setTicketsOpen(true)}>Returned tickets</button>}
        {canGenerate && tab === 'vdps' && division.code === 'DIV_13' && <button disabled={busy || !options?.cycles.some(row => row.id === cycleId) || syncing} onClick={() => setHolidayOpen(true)}>Holiday calculation</button>}
        {syncing || queue?.run?.running ? <span role="status">{runProgress(queue?.run)}</span> : queue?.run?.completedAt && <small>Updated {new Date(queue.run.completedAt).toLocaleTimeString()}</small>}
      </div>
      {ticketsOpen && options?.cycles.some(c => c.id === cycleId) && <TicketUpload base={base} cycle={options.cycles.find(c => c.id === cycleId)} onSaved={lynxSaved} onClose={() => setTicketsOpen(false)} onSessionExpired={onSessionExpired} />}
      {holidayOpen && <HolidayCalculation base={base} cycle={options.cycles.find(row => row.id === cycleId)} onClose={() => setHolidayOpen(false)} onSessionExpired={onSessionExpired} onSubmitted={result => {
        setHolidayOpen(false); setNotice('Holiday dates saved. Recalculating provider and independent-operator statements for this cycle.');
        setSyncRequest({ base, cycleId, id: result.run.id, kind: 'holiday' });
        setQueue(previous => previous ? { ...previous, run: result.run } : previous); setRevision(value => value + 1);
      }} />}
      {!finalized && queue?.run?.errors.map((row, index) => <p className="form-error" key={index}>{row.payee?.name ? `${row.payee.name}: ` : ''}{row.message}</p>)}
      {options && !options.cycles.length && <p>No completed cycles are available in this year.</p>}
      {!queue && cycleId && <p role="status">Loading automatic VDPs…</p>}
      {tab === 'issues' ? queue && <StatementIssues key={cycleId} rows={rows} onResolve={onResolve} can={can}
        pending={busy || syncing || queue.run?.running} failed={!!error || !!refreshError || !!queue.run?.errors?.length}
        onOpen={row => {
          setHistoryId('');
          setSelection(previous => ({ ...previous, payeeKey: `${row.payee.type}:${row.payee.id}` }));
          setTab('vdps');
        }} /> : current ? <><div className="vdp-toolbar"><button onClick={() => setSelection(previous => ({ ...previous, payeeKey: '' }))}>{finalized ? '← Finalized VDPs' : '← All VDPs'}</button><strong>{current.payee.name}</strong><span className={`vdp-status vdp-status-${current.status}`}>{statusLabel(current, division)}</span>
        {!finalized && canGenerate && <button disabled={busy || syncing} onClick={() => refreshSource(cycleId, current.id)}>{syncing ? 'Syncing…' : 'Sync now'}</button>}
        {!finalized && can('statements.review') && !current.review && !showingHistory && <button className="statement-primary" disabled={busy || syncing || !current.readiness.ready || !!queue?.run?.running || document?.id !== current.id || document?.contentHash !== current.contentHash || !!documentError} onClick={() => review(current)}>Mark reviewed</button>}
        {canPush && pushable(current) && !showingHistory && <button className="statement-primary" disabled={busy || syncing || !!queue?.run?.running || document?.id !== current.id || document?.contentHash !== current.contentHash || !!documentError} onClick={() => push([current])}>Push to provider</button>}
        {canPush && current.release && !current.release.recall && <button disabled={busy || syncing} onClick={() => recall(current)}>Pull back from provider</button>}
        <button disabled={!document} onClick={() => window.print()}>Print / Save PDF</button>
        {finalized && can('statements.release') && !showingHistory && document?.id === current.id &&
          <ReopenStatement key={current.release.id} row={current} busy={busy || syncing} onConfirm={reason => reopen(current, reason)} />}</div>
        {current.release?.recall?.approvalId && <p className="vdp-subtle">Reopened by {current.release.recall.by.name} · {new Date(current.release.recall.at).toLocaleString()} · {current.release.recall.reason}</p>}
        {current.payee.type === 'operator' ? <p className="vdp-subtle">Independent operator - Internal statement</p> : !current.portalAvailable && <p className="vdp-subtle">Provider portal access is not configured. {can('contracts.view') && onResolve && <button onClick={() => routeTo('contracting')}>Open provider setup</button>}</p>}
        {current.payeeTransition && <p className="vdp-subtle">{transitionLabel(current)}. Service remains with its dated recipient.</p>}
        {!current.payeeTransition && current.relatedOperator && <p className="vdp-subtle">{recipientLink(current)}. Review the dated assignments in Items to resolve.</p>}
        {current.hoursChanged && <p role="status">Schedule A terms or contracted hours changed. Sync this VDP to update the draft.</p>}
        {current.incentiveChanged && <p role="status">Schedule A incentive rules changed. Refresh data before reviewing this draft.</p>}
        {current.ticketsChanged && <p role="status">Returned tickets changed. This draft needs recalculation.</p>}
        {current.holidaysChanged && <p role="status">Holiday dates changed. This draft needs recalculation.</p>}
        {current.compassHoursReview && <p className="statement-notice" role="status">Compare the contracted hours with Compass below or download the discrepancy in Items to resolve.</p>}
        {current.review && <p className="vdp-subtle">Reviewed by {current.review.by.name} · {new Date(current.review.at).toLocaleString()} · {statementMoney(current.review.amountCents)}</p>}
        {current.release && <p className="vdp-subtle">{approvalLabel(current)}{!current.release.recall && current.release.approval ? ` · ${new Date(current.release.approval.at).toLocaleString()}` : ''}</p>}
        {history.some(row => row.status === 'released') && <details className="vdp-history"><summary>Released statements</summary><div className="vdp-toolbar">{history.filter(row => row.status === 'released').map(row => <button key={row.id} aria-pressed={(historyId || current.id) === row.id} onClick={() => setHistoryId(row.id)}>v{row.version} · {new Date(row.createdAt).toLocaleString()}{row.id === current.id ? ' · Current' : ''}</button>)}</div></details>}
        {showingHistory && <p className="statement-notice">Viewing saved v{document?.version}. Its figures stay unchanged. <button onClick={() => setHistoryId('')}>Back to current calculation</button></p>}
        {!showingHistory && !!current.readiness.gaps.length && <section className="vdp-gaps" aria-label="Items to resolve"><h3>Items to resolve</h3><StatementGaps gaps={current.readiness.gaps} divisionCode={division.code} statement={document?.id === current.id ? document : null} onResolve={routeTo} can={can} /></section>}
        {documentError && <p className="form-error" role="alert">{documentError}</p>}
        {document && division.code === 'DIV_13' && document.id === (historyId || current.id) &&
          <StatementAdjustmentEditor key={document.id + ':' + document.contentHash} statement={document} busy={busy}
            save={!finalized && canGenerate && !showingHistory && !syncing && !queue?.run?.running && document.status === 'draft'
              && document.calculation && !document.release && !current.release?.current
              && !document.legacyGroupedPayee && current.contentHash === document.contentHash ? saveAdjustment : undefined} />}
        {division.code === 'DIV_6' && document?.status === 'draft' && !showingHistory && !finalized && !current.release?.current && canGenerate && !syncing && !queue?.run?.running &&
          <StandbyReview key={document.contentHash} statement={document} base={base} onSaved={lynxSaved} onSessionExpired={onSessionExpired} />}
        {document && <StatementDocument statement={document} showGapList={showingHistory}
          onHoursCorrection={!finalized && !current.release?.current && canGenerate && !showingHistory && !syncing && !queue?.run?.running && document.status === 'draft'
            && current.id === document.id && current.contentHash === document.contentHash ? correctHours : undefined} />}
        {!!current.questionCount && document?.stream && <StatementQuestions base={base} stream={document.stream} canReply={can('statements.respond')} onRefreshCycle={!finalized && canGenerate ? refreshSource : null} onSessionExpired={onSessionExpired} />}
      </> : queue && <><div className="vdp-toolbar"><label>Search providers<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>{!finalized && <label>Status<select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All VDPs</option>{Object.entries(labels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}<option value="questions">Open questions</option></select></label>}
        {canPush && <><button disabled={busy || !eligible.length} onClick={() => setSelected(eligible.map(row => row.id))}>Select all reviewed providers{ sibling ? ' · ' + serviceName : '' } ({eligible.length})</button><button className="statement-primary" disabled={busy || syncing || !checked.length || !!queue.run?.running} onClick={() => push(checked)}>Push selected ({checked.length})</button></>}
        {serviceQueue && <CompassTotals combined={!!sibling} rows={[...filtered, ...pending]} />}
      </div><div className="vdp-table-scroll"><table className={finalized ? "vdp-queue vdp-finalized" : "vdp-queue"} aria-label={finalized ? "Finalized VDPs" : "VDP review queue"}><thead><tr>{canPush && <th>Select</th>}<th>Recipient</th>{sibling && <th>Service</th>}
        {serviceQueue && <><th>Completed trips</th><th>System utilization hours</th><th title="On-time performance">OTP</th></>}
        <th>{finalized ? 'Approved amount' : 'Calculated amount'}</th><th>{finalized ? 'Status' : 'Accounting'}</th>{finalized && <th>Pushed by Accounting</th>}<th>Provider approval</th><th>Questions</th><th>Action</th></tr></thead><tbody>{filtered.map(row => <tr key={(row.companion ? sibling.id : division.id) + ':' + row.id}>
        {canPush && <td>{!row.companion && <input aria-label={`Select ${row.payee.name}`} type="checkbox" disabled={!pushable(row) || busy} checked={selected.includes(row.id)} onChange={event => setSelected(previous => event.target.checked ? [...previous, row.id] : previous.filter(id => id !== row.id))} />}</td>}
        {!row.continuation && <th scope={row.paired ? 'rowgroup' : 'row'} rowSpan={row.paired ? 2 : 1}>{row.payee.name}
          {serviceName && !sibling && <small>{serviceName}</small>}
          <small>{row.payee.type === 'operator' ? 'Independent operator · internal only' : 'Provider'}</small>
          {recipientLink(row) && <small>{recipientLink(row)}</small>}</th>}
        {sibling && <td>{row.companion ? dartServices[sibling.code] : serviceName}</td>}
        {serviceQueue && <CompassCells performance={row.performance} />}
        <td>{statementMoney(row.readiness.amountCents)}{!row.readiness.ready && <small>{division.code === 'DIV_13' ? 'Data details available' : `${row.readiness.gaps.length} items to resolve`}</small>}</td><td><span className={`vdp-status vdp-status-${row.status}`}>{statusLabel(row, division)}</span>{row.compassHoursReview && <small>Compass hours need review</small>}</td>{finalized && <td>{row.release.by?.name}<small>{new Date(row.release.at).toLocaleString()}</small></td>}<td>{approvalLabel(row)}{finalized && <small>{new Date(row.release.approval.at).toLocaleString()}</small>}</td><td>{row.questionCount || '—'}</td><td><button onClick={() => row.companion ? switchService(row) : setSelection(previous => ({ ...previous, payeeKey: `${row.payee.type}:${row.payee.id}` }))}>Open VDP</button></td>
      </tr>)}
      {pending.map(row => <tr key={(row.companion ? sibling.id : division.id) + ':' + row.payee.type + ':' + row.payee.id}>
        {canPush && <td />}
        {!row.continuation && <th scope={row.paired ? 'rowgroup' : 'row'} rowSpan={row.paired ? 2 : 1}>{row.payee.name}{serviceName && !sibling && <small>{serviceName}</small>}<small>{row.payee.type === 'operator' ? 'Independent operator' : 'Provider'}</small></th>}
        {sibling && <td>{row.companion ? dartServices[sibling.code] : serviceName}</td>}
        <CompassCells performance={row.performance} />
        <td colSpan={5}><span className="vdp-status">{(row.companion ? otherQueue : queue).run?.running ? 'Calculating VDP…' : 'Calculation incomplete'}</span></td>
      </tr>)}</tbody></table></div>{!filtered.length && !pending.length && <p>{finalized ? 'No matching finalized VDPs for this cycle.' : queue.run?.running && !queue.rows.length && !queue.pending?.length ? serviceQueue ? 'Waiting for published Compass trips for this pay cycle.' : 'VDPs will appear as they are calculated.' : !queue.rows.length && serviceQueue ? queue.run?.errors?.length ? 'Drafts could not be loaded. Check the errors above.' : queue.run ? 'No reportable service or adjustments found for this cycle.' : 'No saved drafts for this cycle.' : 'No matching VDPs for this cycle.'}</p>}</>}
    </>}
  </section>;
}
