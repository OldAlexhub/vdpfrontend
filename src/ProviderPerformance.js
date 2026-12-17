import { useEffect, useState } from 'react';
import { api } from './api';
import './DivisionWorkspace.css';

const number = value => Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 2 }) : 'Pending';
const percent = value => Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : 'Pending';
const metrics = (summary = {}, uber) => uber ? [
  ['Completed trips', summary.completedTrips], ['Online hours', summary.uber?.totalSupplyHours], ['On-trip hours', summary.uber?.onTripHours],
  ['En-route hours', summary.uber?.enrouteHours], ['Acceptance', summary.uber?.acceptanceRate, true],
  ['Driver cancellation', summary.uber?.cancellationRate, true], ['Utilization', summary.uber?.vehicleUtilization, true],
] : [['Completed trips', summary.completedTrips], ['System utilization hours', summary.revenueHours], ['On-time performance', summary.otpPct, true],
  ['Late to first', summary.lateToFirst], ['Late deploy', summary.lateDeploy], ['Route closures', summary.closures]];

function PendingOperators({ operators }) {
  if (!operators.length) return <p className="provider-empty">No pending operators.</p>;
  return <>
    <p className="provider-operator-note">These operators have no recorded trips or service with your company yet.</p>
    <div className="provider-operator-table provider-pending-table">
      <table className="warehouse-table" aria-label="Pending operators">
        <thead><tr><th scope="col">Operator</th><th scope="col">Warehouse status</th></tr></thead>
        <tbody>{operators.map(row => <tr key={row.id}>
          <th scope="row">{row.name}</th>
          <td>{row.warehouseStatus && row.warehouseStatus !== 'CONFLICT'
            ? <span className="provider-warehouse-status">{row.warehouseStatus}</span>
            : row.warehouseStatus === 'CONFLICT' ? 'Conflicting statuses' : 'Status unavailable'}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </>;
}

function OperatorPerformance({ operators, uber, selected, onSelect }) {
  const active = operators.filter(row => !row.pending);
  const pending = operators.filter(row => row.pending);
  const showPending = selected === 'pending' || (!selected && !active.length && pending.length > 0);
  const columns = metrics({}, uber);
  return <>
    <div className="provider-table-heading">
      <h3>Operator performance</h3>
      <div className="asset-activity-tabs provider-operator-tabs" role="group" aria-label="Operator activity">
        <button type="button" aria-pressed={!showPending} onClick={() => onSelect('active')}>Active <span>{active.length}</span></button>
        <button type="button" aria-pressed={showPending} onClick={() => onSelect('pending')}>Pending <span>{pending.length}</span></button>
      </div>
    </div>
    {showPending ? <PendingOperators operators={pending} /> :
      <div className="warehouse-table-scroll provider-operator-table" role="region" aria-label="Operator performance details" tabIndex="0">
        <table className="warehouse-table">
          <thead><tr><th scope="col">Operator</th>{columns.map(([label]) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{active.map(row => <tr key={row.id}>
            <th scope="row">{row.name}</th>
            {row.summary?.daysReported === 0 && !row.summary.lateToFirst && !row.summary.lateDeploy && !row.summary.closures
              ? <td colSpan={columns.length}>No activity in this period</td>
              : metrics(row.summary, uber).map(([label, value, ratio]) =>
                <td key={label}>{!Number.isFinite(value) ? 'Not reported' : ratio ? percent(value) : number(value)}</td>)}
          </tr>)}
          {!active.length && <tr><td colSpan={columns.length + 1}>No active operators.</td></tr>}</tbody>
        </table>
      </div>}
  </>;
}

export default function ProviderPerformance({ onSessionExpired }) {
  const [query, setQuery] = useState({}), [dates, setDates] = useState({ from: '', to: '' });
  const [activity, setActivity] = useState(null);
  const [data, setData] = useState(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setData(null); setError('');
    api('/provider/performance?' + new URLSearchParams(query), { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) { setData(result); setDates(result.period); }
    }).catch(failure => { if (!controller.signal.aborted) { if (failure.status === 401) onSessionExpired?.(); else setError(failure.message); } });
    return () => controller.abort();
  }, [query, retry, onSessionExpired]);
  const uber = data?.division.serviceType === 'uber';
  return <section className="provider-performance" aria-label="Your performance"><div className="provider-section-heading"><h2>Performance</h2><p>Available throughout the cycle, before your VDP is released.</p></div>
    {error && <p role="alert" className="form-error">{error} <button onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
    {!data && !error && <p role="status" className="provider-empty">Loading performance…</p>}
    {data && <><form className="vdp-toolbar provider-performance-filters" onSubmit={event => { event.preventDefault(); setQuery({ profile: data.profile, ...dates }); }}>
      {data.profiles.length > 1 && <label>Profile<select value={data.profile} onChange={event => { setActivity(null); setQuery({ profile: event.target.value }); }}>{data.profiles.map(row => <option key={row.key} value={row.key}>{row.divisionName}</option>)}</select></label>}
      <label>From<input type="date" required value={dates.from} onChange={event => setDates({ ...dates, from: event.target.value })} /></label>
      <label>Through<input type="date" required value={dates.to} onChange={event => setDates({ ...dates, to: event.target.value })} /></label><button className="provider-primary">Show performance</button>
    </form><h3 className="provider-report-context">{data.provider.name} · {data.division.name}</h3>
    <div className="provider-metrics">{metrics(data.provider.summary, uber).map(([label, value, ratio]) => <div key={label}><span>{label}</span><strong>{ratio ? percent(value) : number(value)}</strong></div>)}</div>
    {(uber ? Object.values(data.provider.summary?.uber?.missingInputs || {}).some(value => value > 0) : data.provider.summary?.otpMissingRecords > 0 || data.provider.summary?.otpEstimated) && <p className="provider-coverage">Partial metric coverage</p>}
    <OperatorPerformance operators={data.operators} uber={uber} selected={activity} onSelect={setActivity} /></>}
  </section>;
}
