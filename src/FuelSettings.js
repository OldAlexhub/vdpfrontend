import { useEffect, useState } from 'react';
import { api } from './api';
import ContractTable, { ContractRow } from './ContractTable';

const blank = { mode: 'off', benchmark: '', threshold: '', comparison: 'gt', mpg: {} };
const classes = [['sedan', 'Sedan'], ['minivan', 'Minivan'], ['mini_wav', 'Mini WAV'], ['big_wav', 'Big WAV']];
export default function FuelSettings({ value = blank, onChange, benchmarks = [], divisionId, on, onSessionExpired, compact = false }) {
  const [prices, setPrices] = useState(null), [error, setError] = useState('');
  const orlando = value.locationRequirement === 'Orlando';
  const change = (key, next) => onChange({ ...value, [key]: next });
  useEffect(() => {
    setPrices(null); setError('');
    if (value.mode === 'off' || (!value.benchmark && !orlando) || !on) return;
    const controller = new AbortController();
    const from = new Date(Date.parse(on + 'T00:00:00Z') - 21 * 86400000).toISOString().slice(0, 10);
    const query = new URLSearchParams({ benchmark: orlando ? 'AAA_ORLANDO_REGULAR' : value.benchmark, from: from < '2026-01-01' ? '2026-01-01' : from, to: on });
    api(`/staff/divisions/${encodeURIComponent(divisionId)}/calculation-engine/fuel-prices?${query}`, { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setPrices(result);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      if (failure.status === 401) onSessionExpired(); else setError(orlando ? 'Saved Orlando prices are temporarily unavailable.' : 'Published prices are temporarily unavailable.');
    });
    return () => controller.abort();
  }, [orlando, value.mode, value.benchmark, divisionId, on, onSessionExpired]);
  const publishedPrices = value.mode !== 'off' && value.benchmark && <div className="engine-fuel-prices" aria-live="polite"><strong>Recent published prices</strong>{error || prices?.status === 'unavailable' ? <p>{error || 'The public price feed is temporarily unavailable.'}</p> : !prices ? <p>Loading EIA prices…</p> : <>{prices.observations.length ? <ul>{prices.observations.map((row) => <li key={row.week}>Week of {row.week}<strong>${row.price} / gallon</strong></li>)}</ul> : <p>No price has been published for these weeks.</p>}<a href={prices.url} target="_blank" rel="noreferrer">View EIA source</a></>}</div>;
  if (orlando) return <section className="contract-fuel"><strong>AAA Orlando regular</strong>
    <p>Fuel applies at ${value.threshold} per gallon or higher on the service date. Statements use the saved daily price. Missing dates stay pending.</p>
    {prices?.observations?.length ? <ul>{prices.observations.slice(-7).map(row => <li key={row.date}>{row.date} · ${row.price} / gallon</li>)}</ul>
      : <p>{error || (prices ? 'No prices saved for this period.' : 'Loading saved prices…')}</p>}
    <a href="https://gasprices.aaa.com/?state=FL" target="_blank" rel="noreferrer">View AAA report</a></section>;
  if (value.mode === 'fixed') return <p>Fixed fuel reimbursement per completed trip. No price threshold applies.</p>;
  if (compact) return <section className="contract-fuel" aria-label="Fuel reimbursement settings">
    <ContractTable label="Fuel reimbursement fields">
      <ContractRow label="Fuel method">{(id) => <select aria-labelledby={id} value={value.mode} onChange={(event) => change('mode', event.target.value)}><option value="off">No fuel supplement</option><option value="trip">Per completed trip</option><option value="mileage">In-service mileage</option></select>}</ContractRow>
      {value.mode !== 'off' && <>
        <ContractRow label="Fuel-price benchmark">{(id) => <select aria-labelledby={id} value={value.benchmark} onChange={(event) => change('benchmark', event.target.value)}><option value="">Awaiting contract benchmark</option>{benchmarks.map((row) => <option value={row.id} key={row.id}>EIA {row.label.replace(' gasoline', '')}</option>)}</select>}</ContractRow>
        <ContractRow label="Fuel threshold (USD / gallon)">{(id) => <input aria-labelledby={id} required inputMode="decimal" pattern="[0-9]{1,3}([.][0-9]{1,3})?" value={value.threshold} onChange={(event) => change('threshold', event.target.value)} />}</ContractRow>
        <ContractRow label="Threshold comparison">{(id) => <select aria-labelledby={id} value={value.comparison} onChange={(event) => change('comparison', event.target.value)}><option value="gt">Above threshold</option><option value="gte">At or above threshold</option></select>}</ContractRow>
        {value.mode === 'mileage' && classes.map(([key, label]) => <ContractRow key={key} label={`${label} MPG`}>{(id) => <input aria-labelledby={id} type="number" min="1" max="200" step="1" required value={value.mpg[key] ?? ''} onChange={(event) => change('mpg', { ...value.mpg, [key]: event.target.value })} />}</ContractRow>)}
      </>}
    </ContractTable>
    {value.mode !== 'off' && <>
      
      
      {publishedPrices && <details className="contract-price-history"><summary>Published EIA prices</summary>{publishedPrices}</details>}
    </>}
  </section>;
  return <section className="engine-fuel" aria-label="Fuel reimbursement settings">
    <h5>Fuel reimbursement</h5>
    <div className="engine-edit-grid"><label>Fuel method<select value={value.mode} onChange={(event) => change('mode', event.target.value)}><option value="off">No fuel supplement</option><option value="trip">Per completed trip</option><option value="mileage">In-service mileage</option></select></label>
      {value.mode !== 'off' && <label>Fuel-price benchmark<select value={value.benchmark} onChange={(event) => change('benchmark', event.target.value)}><option value="">Awaiting contract benchmark</option>{benchmarks.map((row) => <option value={row.id} key={row.id}>EIA {row.label.replace(' gasoline', '')}</option>)}</select></label>}</div>
    {value.mode !== 'off' && <>
      <p>EIA prices are Monday observations for the service week, in USD per gallon. They are not seven-day averages. Prices refresh automatically; missing weeks remain pending.</p>
      {value.locationRequirement === 'Orlando' && <p className="engine-tui-rule">This reference specifies Orlando. EIA Florida covers the state; use it only if the applicable contract authorizes that benchmark.</p>}
      <div className="engine-edit-grid"><label>Fuel threshold (USD / gallon)<input required inputMode="decimal" pattern="[0-9]{1,3}([.][0-9]{1,3})?" value={value.threshold} onChange={(event) => change('threshold', event.target.value)} /></label><label>Threshold comparison<select value={value.comparison} onChange={(event) => change('comparison', event.target.value)}><option value="gt">Price is above threshold</option><option value="gte">Price is at or above threshold</option></select></label></div>
      {value.mode === 'trip' ? <p>Qualifying completed trips × the rate with the Conditional fuel purpose above.</p> : <><p>In-service miles ÷ vehicle MPG × the price above baseline. Each duty rounds to the nearest cent. Logged service miles and dated vehicle class must be available.</p><div className="engine-edit-grid">{classes.map(([key, label]) => <label key={key}>{label} MPG<input type="number" min="1" max="200" step="1" required value={value.mpg[key] ?? ''} onChange={(event) => change('mpg', { ...value.mpg, [key]: event.target.value })} /></label>)}</div></>}
      {publishedPrices}
    </>}
  </section>;
}
