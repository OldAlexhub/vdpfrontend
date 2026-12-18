import { useState } from 'react';
import { statementDate, statementMoney } from './StatementDocument';

function cents(text) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole,fraction = ''] = text.split('.');
  const value = Number(whole + fraction.padEnd(2,'0'));
  return value > 0 && Number.isSafeInteger(value) ? value : null;
}

const recipient = section => section.payee || { ...section.provider, type:'provider' };
const owns = (section, row) => recipient(section).type === row.payeeType && recipient(section).id === row.payeeId;

export default function StatementAdjustmentEditor({ statement, save, busy }) {
  const history = statement.adjustmentHistory || [];
  const sections = statement.recipientSections || [statement];
  const [action,setAction] = useState(null);
  const [index,setIndex] = useState(0);
  const [date,setDate] = useState('');
  const [amount,setAmount] = useState('');
  const [description,setDescription] = useState('');
  const [error,setError] = useState('');
  const section = sections[index], payee = recipient(section);
  const range = section.servicePeriod || { from:statement.cycle.startDate, to:statement.cycle.endDate };
  const original = action?.original;
  const credit = action?.kind === 'credit' || original?.kind === 'charge';
  const value = original?.amountCents ?? cents(amount);
  const subtotal = statement.calculation?.knownSubtotalCents;
  const next = Number.isSafeInteger(subtotal) && value ? subtotal + (credit ? value : -value) : null;
  const change = original ? 'Void adjustment' : credit ? 'Add credit' : 'Add charge';
  const voided = new Map(history.filter(row => row.kind === 'void').map(row => [row.voids,row]));

  function start(kind, entry) {
    setIndex(entry ? sections.findIndex(row => owns(row,entry)) : 0);
    setDate(''); setAmount(''); setDescription(''); setError('');
    setAction({kind,original:entry});
  }
  async function submit(event) {
    event.preventDefault();
    if (busy || !save) return;
    if (!value) return setError('Enter a positive amount with up to two decimal places.');
    if (!description.trim()) return setError(original ? 'Enter a reason for voiding this entry.' : 'Enter a description.');
    setError('');
    try {
      await save({kind:action.kind,payeeId:payee.id,payeeType:payee.type,
        ...(original ? {voids:original.id,reason:description.trim()} : {date,amountCents:value,description:description.trim()})});
      setAction(null);
    } catch (failure) { setError(failure.message); }
  }

  if (!save && !history.length) return null;
  return <section className="vdp-adjustments" aria-label="Statement adjustments">
    {save && !action && <div className="vdp-adjustment-actions">
      <strong>Adjustments</strong>
      <button disabled={busy} onClick={() => start('credit')}>Add credit</button>
      <button disabled={busy} onClick={() => start('charge')}>Add charge</button>
    </div>}
    {save && action && <form onSubmit={submit} aria-label={change}>
      <strong>{change}</strong>
      {original ? <p>{payee.name} · {original.description} · {statementMoney(original.amountCents)}</p> :
        <div className="vdp-adjustment-fields">
          {sections.length > 1 && <label>Recipient<select value={index} onChange={event => { setIndex(Number(event.target.value)); setDate(''); }}>
            {sections.map((item,i) => <option key={i} value={i}>{recipient(item).name} · {recipient(item).type === 'provider' ? 'Provider' : 'Independent operator'}</option>)}
          </select></label>}
          <label>Adjustment date<input type="date" required min={range.from} max={range.to} value={date} onChange={event => setDate(event.target.value)} /></label>
          <label>Amount ($)<input inputMode="decimal" required placeholder="0.00" value={amount} onChange={event => setAmount(event.target.value)} /></label>
        </div>}
      <label>{original ? 'Reason for voiding (staff only)' : 'Description shown on the statement'}
        <input required maxLength={180} value={description} onChange={event => setDescription(event.target.value)} />
      </label>
      <div className="vdp-adjustment-actions">
        <output aria-live="polite">{Number.isSafeInteger(next) ? 'Subtotal ' + statementMoney(subtotal) + ' → ' + statementMoney(next)
          : credit ? 'Increases the subtotal' : 'Reduces the subtotal'}</output>
        <button type="button" disabled={busy} onClick={() => setAction(null)}>Cancel</button>
        <button type="submit" disabled={busy} className="statement-primary">{original ? 'Confirm void' : credit ? 'Save credit' : 'Save charge'}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>}
    {history.length > 0 && <details>
      <summary>Adjustment history</summary>
      {history.filter(row => row.kind !== 'void').map(row => {
        const reversal = voided.get(row.id);
        const owner = sections.find(item => owns(item,row));
        return <div className="vdp-adjustment-actions" key={row.id}>
          <div><strong>{row.kind === 'credit' ? 'Credit' : 'Charge'} · {statementMoney(row.amountCents)}</strong> · {row.description}
            <small>{owner && recipient(owner).name} · {statementDate(row.date)} · Added by {row.createdBy.name} on {new Date(row.createdAt).toLocaleString()}</small>
            {reversal && <small>Voided by {reversal.createdBy.name} on {new Date(reversal.createdAt).toLocaleString()} · {reversal.reason}</small>}
          </div>
          {owner && save && !reversal && <button disabled={busy || !!action} onClick={() => start('void',row)}>Void</button>}
        </div>;
      })}
    </details>}
  </section>;
}
