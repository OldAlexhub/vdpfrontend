import { useEffect, useState } from 'react';
import { api } from './api';

const hours = (value) => value == null ? 'Not available' : value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const labels = { matched: 'Matched', different: 'Difference', missing: 'Missing data', review: 'Needs review' };

export default function ContractHoursCheck({ divisionId, serviceType, onSessionExpired }) {
  const [opened, setOpened] = useState(false);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ data: null, loading: false, error: '' });
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    api(`/staff/divisions/${encodeURIComponent(divisionId)}/calculation-engine/contract-hours`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setState({ data, loading: false, error: '' });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      if (error.status === 401) onSessionExpired();
      else setState((previous) => ({ ...previous, loading: false, error: error.message }));
    });
    return () => controller.abort();
  }, [divisionId, opened, revision, onSessionExpired]);
  const rows = state.data?.rows.filter((row) => filter === 'all' || row.status === filter) || [];
  const pages = Math.max(1, Math.ceil(rows.length / 25)), currentPage = Math.min(page, pages);
  return <section className="engine-hours-check" aria-labelledby="hours-check-title"><div className="engine-hours-heading"><div><h3 id="hours-check-title">Contracted hours check</h3><p>Compare Orion provider commitments with Compass {serviceType === 'uber' ? 'weekly supply plans' : 'master run cuts'}.</p></div><button disabled={state.loading} onClick={() => { setOpened(true); setRevision((value) => value + 1); }}>{state.loading ? 'Comparing…' : opened ? 'Refresh comparison' : 'Compare current commitments'}</button></div>
    {!opened && <p className="engine-input-note">This checks the current recurring weekly commitment at provider level. It does not treat contracted hours as hours already worked.</p>}
    {state.error && <p className="form-error" role="alert">{state.error}{state.data && ' Showing the last loaded comparison.'}</p>}
    {state.loading && !state.data && <p role="status">Reading Orion and Compass commitments…</p>}
    {state.data && <><p className="engine-input-note">{state.data.basis}. As of {state.data.asOf}. {state.data.latestOrionImport && `Orion import: ${new Date(state.data.latestOrionImport).toLocaleDateString('en-US')}.`} Difference = Compass − Orion.</p>
      {state.data.unownedAssignments > 0 && <p className="directory-notice">{state.data.unownedAssignments} scheduled assignment-days have no confirmed provider ownership and are excluded from provider totals.</p>}
      <div className="engine-hours-filters" role="group" aria-label="Contracted hours status"><button aria-pressed={filter === 'all'} onClick={() => { setFilter('all'); setPage(1); }}>All {state.data.rows.length}</button>{Object.entries(labels).map(([key, label]) => <button key={key} aria-pressed={filter === key} onClick={() => { setFilter(key); setPage(1); }}>{label} {state.data.counts[key]}</button>)}</div>
      {rows.length ? <div className="engine-rate-scroll" tabIndex="0" aria-label="Contracted hours comparison"><table className="engine-rates"><thead><tr><th scope="col">Provider</th><th scope="col">Orion hours / week</th><th scope="col">Compass hours / week</th><th scope="col">Difference</th><th scope="col">Check</th></tr></thead><tbody>{rows.slice((currentPage - 1) * 25, currentPage * 25).map((row) => <tr key={row.providerId}><th scope="row">{row.providerName}</th><td>{hours(row.orionHours)}</td><td>{hours(row.compassHours)}</td><td>{row.difference > 0 ? '+' : ''}{hours(row.difference)}</td><td><span className={`engine-hours-status engine-hours-${row.status}`}>{labels[row.status]}</span></td></tr>)}</tbody></table></div> : <p className="engine-input-note">No providers in this comparison match the selected status.</p>}
      <div className="warehouse-pagination"><span>{rows.length} providers</span><div><button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button><span>{currentPage} / {pages}</span><button disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Next</button></div></div>
      <p className="engine-input-note">Differences are reported for review. Neither source is changed, and provider-level hours are not duplicated onto individual operators.</p>
    </>}
  </section>;
}
