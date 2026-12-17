import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import './ProviderReports.css';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const money = value => Number.isSafeInteger(value) ? dollars.format(value / 100) : 'Pending';
export const quantity = value => Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—';
export const percent = value => Number.isFinite(value) ? (value * 100).toFixed(1) + '%' : '—';
export const day = value => new Date(value + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const clock = (value, timeZone, fallback) => value && Number.isFinite(Date.parse(value)) && timeZone
  ? new Date(value).toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }) : fallback || '—';

// Poll only the saved report version while visible. A failed recheck keeps the
// last result for this exact selection, but never across profiles or lost access.
export function useProviderReport(path, query, onSessionExpired) {
  const url = path + '?' + new URLSearchParams(query);
  const [state, setState] = useState({});
  const retry = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer, loading = false, version, previous;
    async function load() {
      if (controller.signal.aborted || loading || document.hidden) return;
      clearTimeout(timer);
      loading = true;
      try {
        const result = await api(version ? url + '&version=' + version : url, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (result.unavailable && previous && !previous.unavailable && result.profile === previous.profile
          && result.through === previous.through && result.pushedAt === previous.pushedAt
          && result.refreshedAt === previous.refreshedAt) {
          version = null;
          // An adjustment outage must not freeze separately calculated weekly
          // TUI targets when accounting adds or removes holiday dates.
          if (result.weekly) previous = { ...previous, weekly: result.weekly, asOf: result.asOf };
          setState({ url, data: previous, error: 'Adjustment data is temporarily unavailable.' });
          return;
        }
        if (!result.unchanged) {
          version = result.version;
          previous = result;
        } else if (result.activity) {
          previous = { ...previous, activity: result.activity };
        }
        setState({ url, data: previous, checkedAt: new Date() });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.status === 401) onSessionExpired?.();
        if (error.status >= 400 && error.status < 500) { previous = null; version = null; }
        setState({ url, data: previous, error: error.message });
      } finally {
        loading = false;
        if (!controller.signal.aborted) timer = setTimeout(load, 60000);
      }
    }
    retry.current = load;
    load();
    document.addEventListener('visibilitychange', load);
    window.addEventListener('focus', load);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('focus', load);
    };
  }, [url, onSessionExpired]);
  return { ...(state.url === url ? state : {}), retry: () => retry.current?.() };
}

export function ReportStatus({ data, error, retry, checkedAt, label, reset }) {
  if (error) return <p role="alert" className="form-error">{error} {data && 'Showing the last available report. Status may have changed.'} <button onClick={retry}>Try again</button>
    {!data && reset && <button onClick={reset}>Reset filters</button>}</p>;
  if (!data) return <p role="status" className="provider-empty">Loading {label}…</p>;
  return <div className="report-freshness">
    {data.refreshedAt && <span>Performance snapshot from {new Date(data.refreshedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</span>}
    {data.activity?.stale ? <span role="alert">Compass refresh failed. Showing saved activity and retrying automatically.</span>
      : data.activity?.checkedAt ? <span>Compass activity checked {new Date(data.activity.checkedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>
      : checkedAt && <span>Finance checked {checkedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>}
  </div>;
}

export function ReportTable({ title, headers, rows, cells }) {
  return <div className="warehouse-table-scroll report-ledger" role="region" aria-label={title} tabIndex="0">
    <table className="warehouse-table">
      <thead><tr>{headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{cells(row).map((value, column) =>
        <td key={headers[column]} data-label={headers[column]}>{value}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

export function ReportTabs({ label, choices, value, onChange }) {
  return <div className="report-tabs" role="group" aria-label={label}>
    {choices.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>)}
  </div>;
}

export function ReportPages({ page, pages, onChange }) {
  if (pages < 2) return null;
  return <div className="report-pages">
    <button disabled={page === 1} onClick={() => onChange(page - 1)}>Previous</button>
    <span>Page {page} of {pages}</span>
    <button disabled={page === pages} onClick={() => onChange(page + 1)}>Next</button>
  </div>;
}

// Keep missing data distinct from a reported zero. Every value is reachable
// with a pointer or keyboard, even on a small screen with a long date range.
export function TrendChart({ title, rows, choices }) {
  const bars = useRef(null);
  const [metric, setMetric] = useState(choices[0][0]);
  const [focus, setFocus] = useState(null);
  const [field, label, format] = choices.find(([key]) => key === metric) || choices[0];
  const known = rows.filter(row => Number.isFinite(row[field]));
  const high = format === percent ? 1 : Math.max(1, ...known.map(row => row[field]));
  const selected = rows.find(row => row.date === focus) || known.at(-1);
  const lastDate = known.at(-1)?.date;
  useEffect(() => {
    const bar = bars.current?.querySelector('[aria-pressed="true"]');
    if (!focus && bar) bars.current.scrollLeft = bar.offsetLeft + bar.offsetWidth - bars.current.clientWidth;
  }, [field, focus, lastDate]);
  return <section className="report-chart">
    <div className="report-chart-heading"><h3>{title}</h3>
      <select aria-label={title + ' metric'} value={field} onChange={event => { setMetric(event.target.value); setFocus(null); }}>
        {choices.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </div>
    {!known.length ? <p className="provider-empty">No reported values for this metric.</p> : <>
      <div className="report-chart-value" aria-live="polite"><strong>{Number.isFinite(selected[field]) ? format(selected[field]) : 'Not reported'}</strong>
        <span>{label} · {day(selected.date)}</span>
        {field === 'otpPct' && selected.otpEligible > 0 && <span>{selected.otpEstimated && 'Estimated · '}
          {quantity(selected.otpOnTime)} of {quantity(selected.otpEligible)} eligible pickups on time
          {selected.otpPartial && ' · Partial coverage'}</span>}</div>
      <div className="report-bars" ref={bars} role="group" aria-label={label + ' by service date'}>
        {rows.map(row => {
          const valid = Number.isFinite(row[field]);
          const description = day(row.date) + ' · ' + (valid ? format(row[field]) : 'Not reported');
          return <button key={row.date} aria-label={description} title={description} aria-pressed={row === selected}
            onFocus={() => setFocus(row.date)} onMouseEnter={() => setFocus(row.date)} onClick={() => setFocus(row.date)}>
            <span style={{ height: valid ? Math.max(1, row[field] / high * 100) + '%' : '0' }} />
            <small>{day(row.date)}</small>
          </button>;
        })}
      </div>
    </>}
  </section>;
}

export function Breakdown({ title, rows, format }) {
  const high = Math.max(1, ...rows.map(row => row.value || 0));
  return <section className="report-chart"><h3>{title}</h3>
    {!rows.length && <p className="provider-empty">No activity in this period.</p>}
    {rows.map((row, index) => <div className="report-breakdown" key={index}>
      <span>{row.label}</span><strong>{format(row.value)}</strong>
      <div><span style={{ width: (row.value || 0) / high * 100 + '%' }} /></div>
    </div>)}
  </section>;
}
