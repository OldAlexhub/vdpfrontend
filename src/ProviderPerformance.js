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

export default function ProviderPerformance({ onSessionExpired }) {
  const [query, setQuery] = useState({}), [dates, setDates] = useState({ from: '', to: '' });
  const [data, setData] = useState(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setData(null); setError('');
    api('/provider/performance?' + new URLSearchParams(query), { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) { setData(result); setDates(result.period); }
    }).catch(failure => { if (!controller.signal.aborted) { if (failure.status === 401) onSessionExpired?.(); else setError(failure.message); } });
    return () => controller.abort();
  }, [query, retry, onSessionExpired]);
  const uber = data?.division.serviceType === 'uber';
  return <section aria-label="Your performance"><h2>Performance</h2>
    {error && <p role="alert">{error} <button onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
    {!data && !error && <p role="status">Loading performance…</p>}
    {data && <><form className="vdp-toolbar" onSubmit={event => { event.preventDefault(); setQuery({ profile: data.profile, ...dates }); }}>
      {data.profiles.length > 1 && <label>Profile<select value={data.profile} onChange={event => setQuery({ profile: event.target.value })}>{data.profiles.map(row => <option key={row.key} value={row.key}>{row.divisionName}</option>)}</select></label>}
      <label>From<input type="date" required value={dates.from} onChange={event => setDates({ ...dates, from: event.target.value })} /></label>
      <label>Through<input type="date" required value={dates.to} onChange={event => setDates({ ...dates, to: event.target.value })} /></label><button>Show performance</button>
    </form><h3>{data.provider.name} · {data.division.name}</h3>
    <div className="performance-metrics">{metrics(data.provider.summary, uber).map(([label, value, ratio]) => <div key={label}><span>{label}</span><strong>{ratio ? percent(value) : number(value)}</strong></div>)}</div>
    {(uber ? Object.values(data.provider.summary?.uber?.missingInputs || {}).some(value => value > 0) : data.provider.summary?.otpMissingRecords > 0 || data.provider.summary?.otpEstimated) && <p>Partial metric coverage</p>}
    <div className="warehouse-table-scroll"><table className="warehouse-table"><thead><tr><th>Operator</th>{metrics({}, uber).map(([label]) => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{data.operators.map(row => <tr key={row.id}><th scope="row">{row.name}</th>{metrics(row.summary, uber).map(([label, value, ratio]) => <td key={label}>{ratio ? percent(value) : number(value)}</td>)}</tr>)}</tbody></table></div>
    {!data.operators.length && <p>No reported activity for this period.</p>}</>}
  </section>;
}
