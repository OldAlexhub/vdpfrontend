import React, { useEffect, useRef, useState } from 'react';
import { api } from './api';

const datesIn = cycle => Array.from({ length: 14 }, (_, index) => new Date(Date.parse(cycle.startDate + 'T12:00:00Z') + index * 86400000).toISOString().slice(0, 10)).filter(date => date <= cycle.endDate);
const label = date => new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
export default function HolidayCalculation({ base, cycle, onClose, onSubmitted, onSessionExpired }) {
  const dialog = useRef(null);
  const [state, setState] = useState(null), [dates, setDates] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    if (dialog.current?.showModal) dialog.current.showModal();
    else if (dialog.current) dialog.current.open = true;
    const controller = new AbortController();
    api(`${base}/statement-holidays?${new URLSearchParams({ cycleId: cycle.id })}`, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) { setState(data); setDates(data.dates || []); }
    }).catch(failure => { if (!controller.signal.aborted) { if (failure.status === 401) onSessionExpired?.(); else setError(failure.message); } });
    return () => controller.abort();
  }, [base, cycle.id, onSessionExpired]);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api(base + '/statement-holidays', { method: 'POST', body: JSON.stringify({ cycleId: cycle.id, dates: dates.slice().sort(), expectedId: state.id || null }) });
      onSubmitted(result);
    } catch (failure) { if (failure.status === 401) onSessionExpired?.(); else setError(failure.message); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="holiday-dialog" aria-labelledby="holiday-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={submit}><h3 id="holiday-title">Holiday calculation</h3><p>Select the holiday dates for providers and independent operators in this pay cycle. Each statement uses its own contracted schedule. Required TUI hours are reduced; hours worked still count.</p>
      {error && <p role="alert" className="form-error">{error}</p>}
      {!state ? <p role="status">Loading holiday dates...</p> : <fieldset disabled={busy}><legend>Holiday dates</legend><div className="holiday-dates">{datesIn(cycle).map(date => <label key={date}><input type="checkbox" checked={dates.includes(date)} onChange={event => setDates(previous => event.target.checked ? [...previous, date] : previous.filter(value => value !== date))} />{label(date)}</label>)}</div></fieldset>}
      <div className="vdp-toolbar"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="statement-primary" disabled={busy || !state}>{busy ? 'Submitting...' : 'Submit'}</button></div>
    </form>
  </dialog>;
}
