import { useEffect, useState } from 'react';
import { api } from './api';
import { documentUrl } from './documents';

export function UberStandards({ schedule }) {
  if (!schedule.uberStandards?.length) return null;
  return <div className="uber-contract-standards"><h5>Uber contract standards</h5><p>Provider-level weekly requirements. Operator metrics contribute to the fleet totals; they do not independently establish incentive eligibility.</p><dl>{schedule.uberStandards.map((rule, index) => <div key={index}><dt>{rule.label}</dt><dd>{rule.requirement}{rule.page && <a href={documentUrl(`${schedule.source.url}#page=${rule.page}`)} target="_blank" rel="noreferrer">Source page {rule.page}</a>}</dd></div>)}</dl><p className="uber-evidence-note">Reported online hours are not automatically qualifying supply hours. Time-window, service-area, authorization and source-completeness checks remain necessary. Incentive eligibility and payments are not calculated here.</p></div>;
}

export default function UberContractReference({ division, period, onSessionExpired }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ data: null, error: '' });
  const [retry, setRetry] = useState(0);
  const date = period?.to;
  useEffect(() => {
    if (!open || !date) return;
    const controller = new AbortController(); setState({ data: null, error: '' });
    api(`/staff/divisions/${encodeURIComponent(division.id)}/calculation-engine?on=${encodeURIComponent(date)}`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setState({ data, error: '' });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      if (error.status === 401) onSessionExpired();
      else setState({ data: null, error: error.message });
    });
    return () => controller.abort();
  }, [division.id, date, open, retry, onSessionExpired]);
  return <details className="uber-contract-reference warehouse-panel" onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Uber contract standards for {division.name}</summary>{open && <>
    <p className="table-context">Contract reference as of {date}. The activity totals above cover the selected reporting period; weekly contract assessment uses the boundaries and conditions below. Earlier versions remain in Calculation Engine.</p>
    {state.error && <p role="alert">{state.error} <button onClick={() => setRetry((value) => value + 1)}>Try again</button></p>}
    {!state.data && !state.error && <p role="status">Loading this division’s contract standards…</p>}
    {state.data && (state.data.schedules.filter((schedule) => schedule.uberStandards).length ? state.data.schedules.filter((schedule) => schedule.uberStandards).map((schedule) => <div key={schedule.id}><UberStandards schedule={schedule} />{schedule.history?.some((row) => row.effectiveFrom >= period.from && row.effectiveFrom <= period.to) && <p className="table-context">This reporting period contains a terms change. Review each effective period in Calculation Engine before assessing a contract week.</p>}</div>) : <p className="table-context">No Uber contract standards have been supplied for this division. Another division’s thresholds will not be substituted.</p>)}
  </>}</details>;
}
