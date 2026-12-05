import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { usePermissions } from './Permissions';
import StatementDocument, { statementDate, statementMoney } from './StatementDocument';
import StatementQuestions from './StatementQuestions';
import './Statements.css';
import './StatementWorkflow.css';

const labels = { needs_data: 'Needs data', ready: 'Ready for review', reviewed: 'Reviewed', released: 'With provider', approved: 'Approved' };
const memoryKey = divisionId => `compass-finance.vdp-queue.${divisionId}`;
const remembered = id => { try { return JSON.parse(sessionStorage.getItem(memoryKey(id))) || {}; } catch { return {}; } };
const approvalLabel = row => row.release?.approval ? row.release.approval.method === 'automatic' ? 'Auto-approved' : 'Provider approved' : row.release?.current ? 'Awaiting provider' : row.release ? 'Earlier version released' : 'Not released';

export default function StatementQueue({ division, onSessionExpired, onResolve }) {
  const can = usePermissions(), base = `/staff/divisions/${encodeURIComponent(division.id)}`;
  const [selection, setSelection] = useState(() => remembered(division.id));
  const [options, setOptions] = useState(null), [queue, setQueue] = useState(null), [tab, setTab] = useState('vdps');
  const [selected, setSelected] = useState([]), [document, setDocument] = useState(null), [documentError, setDocumentError] = useState('');
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState('all'), [search, setSearch] = useState('');
  const [history, setHistory] = useState([]), [historyId, setHistoryId] = useState('');
  const canGenerate = can('statements.edit') || can('statements.review');
  const { cycleId = '', year = '', payeeKey = '' } = selection;
  const requestError = useRef(onSessionExpired); requestError.current = onSessionExpired;
  useEffect(() => { try { sessionStorage.setItem(memoryKey(division.id), JSON.stringify(selection)); } catch { /* Optional selector memory. */ } }, [selection, division.id]);
  useEffect(() => {
    const controller = new AbortController(); setOptions(null);
    api(`${base}/statement-options${year ? `?year=${encodeURIComponent(year)}` : ''}`, { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setOptions(data); setSelection(previous => ({ ...previous, cycleId: data.cycles.some(row => row.id === previous.cycleId) ? previous.cycleId : data.cycles.at(-1)?.id || '' }));
    }).catch(failure => { if (!controller.signal.aborted) { if (failure.status === 401) requestError.current?.(); else setError(failure.message); } });
    return () => controller.abort();
  }, [base, year]);
  useEffect(() => {
    if (!cycleId || !options?.cycles.some(row => row.id === cycleId)) return;
    let disposed = false, timer, inFlight = false;
    const controller = new AbortController(); setQueue(null); setSelected([]); setError('');
    async function load() {
      if (disposed || inFlight) return;
      inFlight = true;
      try {
        const data = await api(`${base}/statement-queue?${new URLSearchParams({ cycleId })}`, { signal: controller.signal });
        if (!disposed) { setQueue(data); setError(''); timer = setTimeout(load, data.run?.running ? 1500 : 60000); }
      } catch (failure) { if (!disposed) { if (failure.status === 401) requestError.current?.(); else { setError(failure.message); timer = setTimeout(load, 10000); } } }
      finally { inFlight = false; }
    }
    async function start() {
      try { if (canGenerate) await api(base + '/statement-runs', { method: 'POST', body: JSON.stringify({ cycleId }), signal: controller.signal }); }
      catch (failure) { if (!disposed && failure.name !== 'AbortError') setError(failure.message); }
      if (!disposed) load();
    }
    start();
    const onFocus = () => { if (window.document.visibilityState !== 'hidden') { clearTimeout(timer); load(); } };
    window.addEventListener('focus', onFocus);
    return () => { disposed = true; clearTimeout(timer); controller.abort(); window.removeEventListener('focus', onFocus); };
  }, [base, cycleId, options, revision, canGenerate]);
  const rows = queue?.rows || [], current = rows.find(row => `${row.payee.type}:${row.payee.id}` === payeeKey);
  useEffect(() => { setHistoryId(''); setHistory([]); }, [cycleId, payeeKey]);
  useEffect(() => {
    if (!current?.id) return;
    const controller = new AbortController();
    api(base + '/statements', { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setHistory(data.statements.filter(row => row.cycle.id === cycleId && `${row.payee?.type || 'provider'}:${row.payee?.id || row.provider.id}` === payeeKey));
    }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [base, current?.id, cycleId, payeeKey]);
  const showingHistory = !!historyId && historyId !== current?.id;
  useEffect(() => {
    setDocument(null); setDocumentError('');
    if (!current?.id) return;
    const controller = new AbortController();
    api(`${base}/statements/${historyId || current.id}`, { signal: controller.signal }).then(data => { if (!controller.signal.aborted) setDocument(data); }).catch(failure => { if (!controller.signal.aborted) setDocumentError(failure.message); });
    return () => controller.abort();
  }, [base, current?.id, historyId]);
  const pushable = row => row.status === 'reviewed' && row.portalAvailable && !row.release?.current;
  const eligible = rows.filter(pushable), checked = eligible.filter(row => selected.includes(row.id));
  const filtered = rows.filter(row => row.payee.name.toLowerCase().includes(search.toLowerCase().trim()) && (filter === 'all' || (filter === 'questions' ? row.questionCount > 0 : row.status === filter)));
  async function perform(action, success) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); setNotice(success); setSelected([]); }
    catch (failure) { if (failure.status === 401) requestError.current?.(); else setError(failure.message); }
    finally { setBusy(false); setRevision(value => value + 1); }
  }
  const review = row => perform(() => api(base + '/statement-reviews', { method: 'POST', body: JSON.stringify({ statementId: row.id, contentHash: row.contentHash }) }), 'Accounting review saved for this exact version.');
  const push = entries => perform(() => api(base + '/statement-releases', { method: 'POST', body: JSON.stringify({ entries: entries.map(row => ({ statementId: row.id, reviewId: row.review.id })) }) }), `${entries.length} VDP${entries.length === 1 ? '' : 's'} pushed to provider portals.`);
  async function refreshSource(cycle = cycleId) {
    setTab('vdps'); setSelection(previous => ({ ...previous, cycleId: cycle, year: cycle.slice(4, 8) }));
    await perform(() => api(base + '/statement-runs', { method: 'POST', body: JSON.stringify({ cycleId: cycle, refresh: true }) }), 'Reading source data and recalculating. Released versions remain in history.');
  }
  const routeTo = destination => onResolve?.({ destination, payee: current.payee, cycle: current.cycle });
  return <section className="vdp-workspace" aria-label="VDP accounting workspace">
    <header className="vdp-heading"><div><h2>Statements</h2><p>Automatic VDPs → Accounting review → Provider release</p></div><span className="vdp-subtle">Amounts come from reported data and dated terms.</span></header>
    <div className="vdp-tabs" role="group" aria-label="Statement workspace sections"><button aria-pressed={tab === 'vdps'} onClick={() => setTab('vdps')}>VDPs</button><button aria-pressed={tab === 'questions'} onClick={() => setTab('questions')}>Provider questions</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="statement-notice" role="status">{notice}</p>}
    {tab === 'questions' ? <StatementQuestions base={base} canReply={can('statements.respond')} onRefreshCycle={canGenerate ? refreshSource : null} onSessionExpired={onSessionExpired} /> : <>
      <div className="vdp-toolbar"><label>Year<select value={year || options?.asOf.slice(0, 4) || ''} onChange={event => setSelection({ year: event.target.value, cycleId: '', payeeKey: '' })}>{options ? Array.from({ length: Number(options.asOf.slice(0, 4)) - 2025 }, (_, index) => String(2026 + index)).map(value => <option key={value}>{value}</option>) : <option>Loading…</option>}</select></label>
        <label>Pay cycle<select value={cycleId} onChange={event => setSelection(previous => ({ ...previous, cycleId: event.target.value, payeeKey: '' }))}><option value="">Choose a completed cycle</option>{options?.cycles.slice().reverse().map(row => <option key={row.id} value={row.id}>{statementDate(row.startDate)} – {statementDate(row.endDate)}</option>)}</select></label>
        {canGenerate && <button disabled={busy || !cycleId || queue?.run?.running} onClick={() => refreshSource()}>Refresh from source</button>}
        {queue?.run?.running ? <span role="status">Calculating {queue.run.processed} / {queue.run.total}…</span> : queue?.run?.completedAt && <small>Updated {new Date(queue.run.completedAt).toLocaleTimeString()}</small>}
      </div>
      {queue?.run?.errors.map((row, index) => <p className="form-error" key={index}>{row.payee?.name ? `${row.payee.name}: ` : ''}{row.message}</p>)}
      {options && !options.cycles.length && <p>No completed cycles are available in this year.</p>}
      {!queue && cycleId && <p role="status">Loading automatic VDPs…</p>}
      {current ? <><div className="vdp-toolbar"><button onClick={() => setSelection(previous => ({ ...previous, payeeKey: '' }))}>← All VDPs</button><strong>{current.payee.name} · v{current.version}</strong><span className={`vdp-status vdp-status-${current.status}`}>{labels[current.status]}</span>
        {can('statements.review') && !current.review && !showingHistory && <button className="statement-primary" disabled={busy || !current.readiness.ready || !!queue?.run?.running || document?.id !== current.id || !!documentError} onClick={() => review(current)}>Mark reviewed</button>}
        {can('statements.release') && pushable(current) && !showingHistory && <button className="statement-primary" disabled={busy || !!queue?.run?.running || document?.id !== current.id || !!documentError} onClick={() => push([current])}>Push to provider</button>}
        <button disabled={!document} onClick={() => window.print()}>Print / Save PDF</button></div>
        {current.payee.type === 'operator' ? <p className="vdp-subtle">Independent operator: accounting VDP only. Portal access begins after they become a provider.</p> : !current.portalAvailable && <p className="vdp-subtle">Provider portal access is not configured. {can('contracts.view') && onResolve && <button onClick={() => routeTo('contracting')}>Open provider setup</button>}</p>}
        {current.review && <p className="vdp-subtle">Reviewed by {current.review.by.name} · {new Date(current.review.at).toLocaleString()} · {statementMoney(current.review.amountCents)}</p>}
        {current.release && <p className="vdp-subtle">{approvalLabel(current)}{current.release.approval ? ` · ${new Date(current.release.approval.at).toLocaleString()}` : ''}. Submission deadline: {statementDate(current.cycle.submissionCloseDate)} (Eastern time).</p>}
        <details className="vdp-history"><summary>Saved versions ({history.length})</summary><div className="vdp-toolbar">{history.map(row => <button key={row.id} aria-pressed={(historyId || current.id) === row.id} onClick={() => setHistoryId(row.id)}>v{row.version} · {new Date(row.createdAt).toLocaleString()}{row.id === current.id ? ' · Current' : ''}</button>)}</div></details>
        {showingHistory && <p className="statement-notice">Viewing saved v{document?.version}. Its figures stay unchanged. <button onClick={() => setHistoryId('')}>Back to current calculation</button></p>}
        {!showingHistory && !!current.readiness.gaps.length && <section className="vdp-gaps" aria-label="Items to resolve"><h3>Items to resolve ({current.readiness.gaps.length})</h3><p>Fix the source record or contract settings, then refresh. Accounting cannot override amounts.</p><div className="vdp-table-scroll"><table><thead><tr><th>Category</th><th>Finding</th><th>Next step</th></tr></thead><tbody>{current.readiness.gaps.map(gap => <tr key={gap.code}><td>{gap.category}</td><th scope="row">{gap.message}{gap.count > 1 && <small>{gap.count} affected records / periods</small>}</th><td><p>{gap.action}</p>{onResolve && ((gap.destination === 'contracting' && can('contracts.view')) || (gap.destination === 'calculation' && can('engines.view')) || (gap.destination === 'assets' && can('assets.view'))) && <button onClick={() => routeTo(gap.destination)}>Open {gap.destination === 'assets' ? 'reporting' : gap.destination === 'contracting' ? 'profile setup' : 'engine'}</button>}</td></tr>)}</tbody></table></div></section>}
        {documentError && <p className="form-error" role="alert">{documentError}</p>}
        {document && <StatementDocument statement={document} showGapList={showingHistory} />}
        {!!current.questionCount && document?.stream && <StatementQuestions base={base} stream={document.stream} canReply={can('statements.respond')} onRefreshCycle={canGenerate ? refreshSource : null} onSessionExpired={onSessionExpired} />}
      </> : queue && <><div className="vdp-toolbar"><label>Search providers<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label><label>Status<select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All VDPs</option>{Object.entries(labels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}<option value="questions">Open questions</option></select></label>
        {can('statements.release') && <><button disabled={busy || !eligible.length} onClick={() => setSelected(eligible.map(row => row.id))}>Select all reviewed providers ({eligible.length})</button><button className="statement-primary" disabled={busy || !checked.length || !!queue.run?.running} onClick={() => push(checked)}>Push selected ({checked.length})</button></>}
      </div><div className="vdp-table-scroll"><table className="vdp-queue" aria-label="VDP review queue"><thead><tr>{can('statements.release') && <th>Select</th>}<th>Recipient</th><th>Calculated amount</th><th>Accounting</th><th>Provider approval</th><th>Questions</th><th>Action</th></tr></thead><tbody>{filtered.map(row => <tr key={row.id}>
        {can('statements.release') && <td><input aria-label={`Select ${row.payee.name}`} type="checkbox" disabled={!pushable(row) || busy} checked={selected.includes(row.id)} onChange={event => setSelected(previous => event.target.checked ? [...previous, row.id] : previous.filter(id => id !== row.id))} /></td>}
        <th scope="row">{row.payee.name}<small>{row.payee.type === 'operator' ? 'Independent operator · internal only' : 'Provider'} · v{row.version}</small></th><td>{statementMoney(row.readiness.amountCents)}{!row.readiness.ready && <small>{row.readiness.gaps.length} items to resolve</small>}</td><td><span className={`vdp-status vdp-status-${row.status}`}>{labels[row.status]}</span></td><td>{approvalLabel(row)}</td><td>{row.questionCount || '—'}</td><td><button onClick={() => setSelection(previous => ({ ...previous, payeeKey: `${row.payee.type}:${row.payee.id}` }))}>Open VDP</button></td>
      </tr>)}</tbody></table></div>{!filtered.length && <p>{queue.run?.running ? 'VDPs will appear as they are calculated.' : 'No matching VDPs for this cycle.'}</p>}</>}
    </>}
  </section>;
}
