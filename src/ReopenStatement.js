import { useState } from 'react';
import { statementDate, statementMoney } from './StatementDocument';

export default function ReopenStatement({ row, busy, onConfirm }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) return <button disabled={busy} onClick={() => setOpen(true)}>Reopen for correction</button>;
  return <form className="vdp-reopen" aria-label="Reopen for correction" onSubmit={event => {
    event.preventDefault();
    if (!busy && reason.trim()) onConfirm(reason.trim());
  }}>
    <strong>{row.payee.name} · {statementMoney(row.readiness.amountCents)}</strong>
    <p>This removes the VDP from Ready for payment and the provider portal. Accounting must review and push the correction again.</p>
    <p>Corrections pushed after {statementDate(row.cycle.submissionCloseDate)} (end of day Eastern time) are automatically approved immediately.</p>
    <label>Reason for reopening (staff only)
      <input required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
    </label>
    <div className="vdp-toolbar">
      <button type="button" disabled={busy} onClick={() => { setOpen(false); setReason(''); }}>Cancel</button>
      <button className="statement-primary" type="submit" disabled={busy || !reason.trim()}>Return to draft</button>
    </div>
  </form>;
}
