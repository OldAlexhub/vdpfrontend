import React, { useEffect, useRef, useState } from 'react';
import StatementOpportunity from './StatementOpportunity';
import StatementAdjustments from './StatementAdjustments';
import StatementLeases from './StatementLeases';
import StatementFuel from './StatementFuel';
import StatementGaps from './StatementGaps';
import StatementHoursReconciliation from './StatementHoursReconciliation';
import './Division13Statement.css';
import { StatementBrand } from './ui';

const number = (value, digits = 2) => Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: digits }) : 'Pending';
const income = row => Number.isSafeInteger(row?.estimatedCoreCents) ? row.estimatedCoreCents + (row.earnedIncentiveCents || 0) : null;
const clock = (value, timezone) => {
  if (!value || !timezone || !Number.isFinite(+new Date(value))) return '-';
  try { return new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)); }
  catch { return '-'; }
};
function serviceStatus(row, statement, date) {
  const reason = row.reason?.replace(/\battendance\b/gi, 'service hours') || 'Complete';
  if (statement.calculation.additionalServicePolicy !== 'div13_incentive_windows_v2'
    || !row.additionalService || row.status !== 'complete' || !Number.isFinite(row.additionalHours)) return reason;
  const minutes = Math.round(row.additionalHours * 60);
  const duration = [minutes >= 60 && Math.floor(minutes / 60) + ' h', minutes % 60 > 0 && minutes % 60 + ' min'].filter(Boolean).join(' ') || '0 min';
  const status = `Additional service · ${duration} excluded from TUI`;
  // Explain a change only when both dated schedules are pinned to this VDP.
  const terms = statement.terms || [];
  const active = terms.find(term => term.from <= row.date && row.date <= term.through)?.schedule?.signedSchedule;
  const listsRoute = schedule => schedule?.routes?.some(item => String(item.route) === String(row.route));
  if (!active?.routes?.length || listsRoute(active)) return status;
  const next = terms.find(term => term.from > row.date && term.from === term.schedule?.signedSchedule?.effectiveFrom
    && listsRoute(term.schedule.signedSchedule));
  return <>{status}<small className="statement-commitment">{next
    ? `Schedule A adds route ${row.route} on ${date(next.from)}.`
    : `Schedule A for this date does not list route ${row.route}.`}</small></>;
}
function Table({ columns, children }) {
  return <div className="statement-table-scroll"><table className="statement-table"><thead><tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
function ContractedHoursCell({ week, save }) {
  const amount = week.holiday?.originalHours ?? week.contractedHours;
  const [editing, setEditing] = useState(false), [hours, setHours] = useState(''), [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setSaving(true); setError('');
    try {
      await save({ weekFrom: week.from, hours: hours === '' ? null : Number(hours), reason, expectedCorrectionId: week.commitment?.correction?.id || null });
      setEditing(false);
    } catch (failure) { setError(failure.message); }
    finally { setSaving(false); }
  }
  return <td>{number(amount)}
    {Number.isFinite(week.commitment?.correction?.hours) && <small className="statement-partial">Draft correction</small>}
    {week.commitment?.source === 'compass_master' && Number.isFinite(amount) && <small className="statement-partial">Compass Monday assignment</small>}
    {week.commitment?.source === 'contract_amendment' && <small className="statement-partial">Dated amendment</small>}
    {save && <div className="vdp-hours-edit">{editing ? <form onSubmit={submit} aria-label={`Contracted hours for week of ${week.from}`}>
      <fieldset disabled={saving}>
        <label>Contracted hours<input type="number" min="0" max="100000" step="0.01" value={hours} onChange={event => setHours(event.target.value)} /></label>
        {week.commitment?.correction && <button type="button" onClick={() => setHours('')}>Restore Compass Monday hours</button>}
        {hours === '' && <small>Saving a blank removes the draft correction.</small>}
        <label>Reason<input required maxLength="500" value={reason} onChange={event => setReason(event.target.value)} /></label>
        <button type="submit" disabled={hours === '' && !week.commitment?.correction}>Save hours</button><button type="button" onClick={() => setEditing(false)}>Cancel</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form> : <button type="button" aria-label={`Edit contracted hours for week of ${week.from}`} onClick={() => { setHours(amount ?? ''); setReason(''); setEditing(true); }}>Edit hours</button>}</div>}
  </td>;
}

export default function Division13Statement({ statement, date, money, showGapList = true, embedded = false, onHoursCorrection }) {
  const report = useRef(null);
  useEffect(() => {
    let closed = [];
    const before = () => { closed = [...report.current.querySelectorAll('details:not([open])')]; closed.forEach(node => { node.open = true; }); };
    const after = () => { closed.forEach(node => { node.open = false; }); closed = []; };
    window.addEventListener('beforeprint', before); window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);
  const { division, provider, cycle, calculation, weekly, operators, totals } = statement;
  const released = statement.status === 'released';
  const trips = calculation.tripDetails || [];
  const bands = [...new Set(trips.map(row => row.band))];
  if (statement.recipientSections?.length) return <article ref={report} className="statement-document division13-report" aria-label={`Statement for ${provider.name}`}>
    <header className="statement-masthead"><div><div className="statement-eyebrow">DIVISION 13 / VENDOR STATEMENT</div><h2>Vendor pay cycle</h2><h3>{statement.recipientSections.map(section => section.payee.name).join(' / ')}</h3></div><StatementBrand /></header>
    <p>{date(cycle.startDate)} – {date(cycle.endDate)} · {released ? `Released VDP · v${statement.version}` : 'Current draft'}</p>
    <p className="statement-detail">Provider service began on {date(statement.payeeTransition.effectiveFrom)}.</p>
    <div className="statement-money-grid">{[['Estimated Revenue', income(calculation)], ['Bonuses / credits', totals.creditsCents], ['Toll expenses', totals.tollExpensesCents], ['Lease deductions', totals.leaseCents], ['Reported deductions', totals.deductionsCents], [released ? 'Released VDP amount' : calculation.status === 'ready' ? 'Calculated VDP amount' : 'Subtotal before gaps', released ? statement.review?.amountCents : calculation.knownSubtotalCents]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{money(value)}</strong>{label === 'Toll expenses' && statement.financial?.tollCoverage?.status === 'partial' && <small className="statement-partial">Partial coverage</small>}</div>)}</div>
    {statement.recipientSections.map(section => <section className="statement-recipient-section" key={`${section.payee.type}:${section.payee.id}`}><h3>{section.payee.name} · {section.payee.type === 'operator' ? 'Independent operator' : 'Provider'}</h3><p>{date(section.servicePeriod.from)} – {date(section.servicePeriod.to)}</p><Division13Statement statement={{ ...section, status: statement.status, payeeTransition: null }} date={date} money={money} showGapList={showGapList} onHoursCorrection={onHoursCorrection} embedded /></section>)}
  </article>;
  return <article ref={report} className="statement-document division13-report" aria-label={`Statement for ${provider.name}`}>
    {!embedded && <header className="statement-masthead"><div><div className="statement-eyebrow">DIVISION 13 / VENDOR STATEMENT</div><h2>Vendor pay cycle</h2><h3>{provider.name}</h3></div><div className="statement-identity"><StatementBrand /><span className="statement-draft">{released ? `Released VDP · v${statement.version}` : 'Current draft'}</span></div></header>}
    {!embedded && <dl className="statement-period"><div><dt>Service period</dt><dd>{date(cycle.startDate)} - {date(cycle.endDate)}</dd></div><div><dt>Submission closes</dt><dd>{date(cycle.submissionCloseDate)}</dd></div><div><dt>Scheduled remittance</dt><dd>{date(cycle.remittanceDate)}</dd></div></dl>}
    {statement.payeeTransition && <p className="statement-detail">{statement.payeeTransition.operatorName} operated independently before {statement.payeeTransition.providerName} service began on {date(statement.payeeTransition.effectiveFrom)}.</p>}
    <div className="statement-money-grid">{[['Estimated Revenue', income(calculation)], ['Bonuses / credits', totals.creditsCents], ['Toll expenses', totals.tollExpensesCents], ['Lease deductions', totals.leaseCents], ['Reported deductions', totals.deductionsCents], [embedded ? 'Section subtotal' : released ? 'Released VDP amount' : calculation.status === 'ready' ? 'Calculated VDP amount' : 'Subtotal before gaps', released && !embedded ? statement.review?.amountCents : calculation.knownSubtotalCents]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{money(value)}</strong>{label === 'Toll expenses' && statement.financial?.tollCoverage?.status === 'partial' && <small className="statement-partial">Partial coverage</small>}{label === 'Estimated Revenue' && !calculation.incentiveComplete && calculation.tui && <small className="statement-partial">TUI pending</small>}</div>)}</div>
    <StatementOpportunity statement={statement} money={money} date={date} />
    <StatementHoursReconciliation weekly={weekly} date={date} />
    <section className="statement-section"><h4>Weekly TUI and tier</h4><Table columns={['Week', 'Contracted hours', 'Holiday hours', 'Adjusted target', 'Actual TUI hours', 'TUI %', 'Tier', 'Completed trips', 'Estimated Revenue']}>
      {weekly.map(week => <tr key={week.from}><th>{date(week.from)}</th><ContractedHoursCell week={week} save={onHoursCorrection && !released ? input => onHoursCorrection({ ...input, payeeType: statement.payee?.type || 'provider', payeeId: statement.payee?.id || provider.id }) : null} /><td>{week.holiday ? number(week.holiday.excludedHours) : '-'}</td><td>{number(week.contractedHours)}</td><td>{number(week.tui?.hours)}
        {calculation.additionalServicePolicy === 'div13_incentive_windows_v2' && (week.additionalRouteHours > 0 || week.tui?.incompleteAdditional) &&
          <small className="statement-partial">Additional service excluded · {number(week.additionalRouteHours)} h{week.tui?.incompleteAdditional ? ' (partial)' : ''}</small>}
      </td><td>{Number.isFinite(week.attainment) ? `${number(week.attainment * 100)}%` : 'Pending'}</td><td>{week.tier}</td><td>{number(week.summary.completedTrips, 0)}</td><td>{money(income(week.calculation))}</td></tr>)}
    </Table>{statement.holidayCalculation?.dates?.length > 0 && <p className="statement-detail">Holiday calculation: {statement.holidayCalculation.dates.map(date).join(', ')}.</p>}</section>
    <StatementAdjustments divisionCode={division.code} adjustments={statement.adjustments} financial={statement.financial} date={date} money={money} />
    <StatementLeases lease={calculation.lease} money={money} date={date} />
    <StatementFuel fuel={calculation.fuel} operators={operators} statementDate={date} statementMoney={money} />
    <section className="statement-section"><h4>Income by operator</h4><Table columns={['Operator', 'Routes', 'Service days', 'TUI hours', 'Completed trips', 'Estimated Revenue']}>
      {operators.map(operator => <tr key={operator.id}><th>{operator.name}</th><td>{[...new Set(calculation.tui?.rows.filter(row => row.operatorId === operator.id).map(row => row.route) || [])].join(', ') || '-'}</td><td>{new Set(calculation.lines.filter(row => row.operatorId === operator.id).map(row => row.date)).size}</td><td>{number(operator.tui?.hours)}</td><td>{number(operator.summary.completedTrips, 0)}</td><td>{money(income(operator.calculation))}</td></tr>)}
    </Table></section>
    <section className="statement-section"><h4>Income by trip distance</h4><Table columns={['Distance', ...weekly.flatMap((week, index) => [`Week ${index + 1} trips`, `Week ${index + 1} income`])]}>
      {bands.map(band => <tr key={band}><th>{band}</th>{weekly.flatMap(week => { const rows = trips.filter(row => row.band === band && row.date >= week.from && row.date <= week.to); return [<td key={week.from + 'count'}>{rows.length}</td>, <td key={week.from + 'income'}>{money(rows.reduce((sum, row) => sum + row.coreCents + (row.incentiveCents || 0), 0))}</td>]; })}</tr>)}
    </Table>{!calculation.tripDetailsComplete && <p className="statement-partial">Partial trip detail. Unresolved trips remain in the reported totals.</p>}</section>
    {operators.map(operator => {
      // Calculation order prioritizes core service when hours overlap. Display each operator's shifts chronologically.
      const service = (calculation.tui?.rows || []).filter(row => row.operatorId === operator.id)
        .sort((a, b) => a.date.localeCompare(b.date) || (a.scheduledStartTime || '').localeCompare(b.scheduledStartTime || ''));
      const ownTrips = trips.filter(row => row.operatorId === operator.id);
      const dates = [...new Set(ownTrips.map(row => row.date))].sort();
      return <details className="statement-operator-detail" key={operator.id}><summary>{operator.name} / Operator detail</summary><div className="operator-print-heading">{operator.name} / Operator detail</div>
        <section className="statement-section"><h4>Daily TUI hours</h4><Table columns={['Service date', 'Route', 'Scheduled window', 'Pullout', 'Pullin', 'TUI hours', 'Status']}>
          {service.map((row, index) => <tr key={index}><th>{date(row.date)}</th><td>{row.route}</td><td>{row.scheduledStartTime || '-'} - {row.scheduledEndTime || '-'}</td><td>{clock(row.actualStartAt, row.timezone)}</td><td>{clock(row.actualEndAt, row.timezone)}</td><td>{number(row.hours)}</td><td>{serviceStatus(row, statement, date)}</td></tr>)}
        </Table></section>
        {dates.map(day => <section className="statement-section trip-day" key={day}><h4>{operator.name} / {date(day)}</h4><Table columns={['Trip ID', 'Route', 'Pickup', 'Drop-off', 'Miles', 'Mileage band', 'Tier', 'Estimated Revenue']}>
          {ownTrips.filter(row => row.date === day).map(row => <tr key={row.shortId}><th>{row.shortId}</th><td>{row.route}</td><td>{clock(row.pickupAt, row.timezone)}</td><td>{clock(row.dropoffAt, row.timezone)}</td><td>{number(row.miles)}</td><td>{row.band}</td><td>{row.tier === null ? 'Pending' : row.tier ? `${row.tier}%` : 'Base'}</td><td>{money(row.coreCents + (row.incentiveCents || 0))}</td></tr>)}
        </Table></section>)}
      </details>;
    })}
    {showGapList && !released && calculation.gaps?.length > 0 && <section className="statement-section"><h4>Items to resolve</h4><StatementGaps gaps={calculation.gaps} statement={statement} /></section>}
    {!embedded && <footer className="statement-footer"><span>{provider.name} | {date(cycle.startDate)} - {date(cycle.endDate)}</span><span>{released ? 'Released VDP' : 'Current draft'}</span></footer>}
  </article>;
}
