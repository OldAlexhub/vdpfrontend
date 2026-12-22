import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import './LynxStatements.css';

const money = cents => Number.isSafeInteger(cents) ? (cents / 100).toLocaleString('en-US', { style:'currency', currency:'USD' }) : 'Pending';
const encode = file => new Promise((resolve,reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = () => reject(new Error('Cannot read the selected file.'));
  reader.readAsDataURL(file);
});

export function TicketUpload({ base, cycle, onClose, onSaved, onSessionExpired }) {
  const dialog = useRef(null);
  const [state,setState] = useState(null), [busy,setBusy] = useState(false), [error,setError] = useState('');
  useEffect(() => {
    dialog.current.showModal?.();
    const controller = new AbortController();
    api(base + '/statement-tickets?' + new URLSearchParams({cycleId:cycle.id}),{signal:controller.signal})
      .then(setState).catch(e => { if (!controller.signal.aborted) e.status === 401 ? onSessionExpired() : setError(e.message); });
    return () => controller.abort();
  },[base,cycle.id,onSessionExpired]);
  async function submit(event) {
    event.preventDefault();
    const files = [...event.currentTarget.elements.workbooks.files];
    if (!files.length || files.length > 2 || files.some(file => !/\.xlsx$/i.test(file.name) || file.size > 600000))
      return setError('Choose one or two Excel exports up to 600 KB each.');
    setBusy(true); setError('');
    try {
      const result = await api(base + '/statement-tickets',{ method:'POST',body:JSON.stringify({
        cycleId:cycle.id, expectedId:state.id, files:await Promise.all(files.map(encode)),
      }) });
      onSaved(result);
    } catch(e) { if (e.status === 401) onSessionExpired(); else setError(e.message); }
    finally { setBusy(false); }
  }
  return <dialog className="holiday-dialog lynx-dialog" ref={dialog} onCancel={e => { e.preventDefault(); if (!busy) onClose(); }} aria-labelledby="ticket-title">
    <form onSubmit={submit}><h3 id="ticket-title">Returned tickets</h3>
      <p>{cycle.startDate} – {cycle.endDate}</p>
      {state?.weeks.map(row => <p key={row.week}><strong>Week of {row.week}</strong> · {row.count} driver-days · {money(row.cashCents)} cash</p>)}
      <label>Weekly ticket exports<input required type="file" name="workbooks" multiple accept=".xlsx" disabled={busy || !state} /></label>
      <p>Upload one or both weeks. Each file replaces the corresponding week for the entire division. Released statements stay fixed.</p>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="vdp-toolbar"><button type="button" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="statement-primary" disabled={busy || !state}>{busy ? 'Reading tickets…' : 'Upload and recalculate'}</button></div>
    </form>
  </dialog>;
}

export function StandbyReview({ statement, base, onSaved, onSessionExpired }) {
  const [error,setError] = useState(''), [busy,setBusy] = useState(false), [status,setStatus] = useState({});
  async function submit(event,row) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      onSaved(await api(base + '/statement-standby',{ method:'POST',body:JSON.stringify({
        statementId:statement.id, contentHash:statement.contentHash, key:row.key, status:form.get('result'),
        days:form.getAll('days'), reason:form.get('reference'),
      }) }));
    } catch(e) { if (e.status === 401) onSessionExpired(); else setError(e.message); }
    finally { setBusy(false); }
  }
  return <>{statement.weekly.flatMap(w => (w.standby || []).filter(row => row.eligible).map(row =>
    <details key={row.key} className="lynx-review"><summary>Review standby · {row.operatorName} · {w.from}</summary>
      <p>{row.days.length} days · {row.hours} hours × {money(row.rateCents)} = {money(row.potentialCents)} if fully available</p>
      <form onSubmit={e => submit(e,row)}>
        <label>Weekly availability<select name="result" required defaultValue="" onChange={e => setStatus({...status,[row.key]:e.target.value})}>
          <option value="" disabled>Choose a result</option><option value="available">Fully available</option>
          <option value="forfeited">Forfeited · use completed trips</option><option value="force_majeure">Force majeure · prorate by day</option>
        </select></label>
        {status[row.key] === 'force_majeure' && <fieldset><legend>Available days</legend>{row.days.map(date =>
          <label key={date}><input name="days" value={date} type="checkbox" /> {date}</label>)}</fieldset>}
        <label>Supporting reference<input required name="reference" maxLength="500" /></label>
        <button className="statement-primary" disabled={busy}>Save and recalculate</button>
      </form>
      {error && <p role="alert" className="form-error">{error}</p>}
    </details>))}</>;
}

export function LynxSummary({ statement }) {
  const { weekly, returnedTickets:tickets } = statement;
  const standby = weekly.flatMap(w => w.standby || []);
  const fields = ['fare','tickets','passes','noPay','cash','reported','difference'];
  return <>
    <section className="statement-section"><h4>Weekly service</h4><div className="statement-table-scroll"><table className="statement-table">
      <thead><tr><th>Week beginning</th><th>Completed trips</th><th>Estimated Revenue</th></tr></thead>
      <tbody>{weekly.map(w => <tr key={w.from}><th>{w.from}</th><td>{w.summary.completedTrips ?? 'Pending'}</td><td>{money(w.calculation?.estimatedCoreCents)}</td></tr>)}</tbody>
    </table></div></section>
    {!!standby.length && <section className="statement-section"><h4>Standby assignments</h4>
      {standby.map(row => <div key={row.key}><strong>{row.operatorName} · {row.hours} hours · {money(row.rateCents)} per unit</strong>
        <p>{row.routes.map(r => r.date + ' · ' + r.route + ' ' + r.startTime + '–' + r.endTime).join(' / ')}</p>
        <p>{row.status === 'forfeited' ? 'Guarantee forfeited. Completed trips apply.' : row.status === 'pending' ?
          'Availability pending · potential guarantee ' + money(row.potentialCents) :
          (row.status === 'force_majeure' ? 'Prorated guarantee ' : 'Guarantee ') + money(row.amountCents)}</p></div>)}
    </section>}
    <section className="statement-section"><h4>Fare collection</h4>
      {tickets?.overlap && <p>Cash is shown for review and excluded from the subtotal because a reported deduction may overlap.</p>}
      {!tickets?.complete && <p>Waiting for matched driver-days. Only reconciled cash is deducted.</p>}
      {!!tickets?.rows.length && <div className="statement-table-scroll"><table className="statement-table">
        <thead><tr>{['Date / driver','Fare','Tickets','PAW passes','No pay',tickets?.overlap ? 'Cash for review' : 'Cash deducted','Reported cash','Reported less deducted'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{tickets.rows.map(r => <tr key={r.date+r.operatorId}><th>{r.date}<small>{r.driver}</small></th>{fields.map(f => <td key={f}>{money(r[f])}</td>)}</tr>)}</tbody>
        <tfoot><tr><th>Matched total</th>{fields.map(f => <td key={f}>{money(tickets.totals[f])}</td>)}</tr></tfoot>
      </table></div>}
    </section>
  </>;
}
