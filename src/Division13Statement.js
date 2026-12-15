import React, { useEffect, useRef } from 'react';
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
function Table({ columns, children }) {
  return <div className="statement-table-scroll"><table className="statement-table"><thead><tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export default function Division13Statement({ statement, date, money, showGapList = true, embedded = false }) {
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
    <p className="statement-detail">One VDP, reconciled from the warehouse transition on {date(statement.payeeTransition.effectiveFrom)}. Each recipient’s service, terms and adjustments appear in its dated section.</p>
    <div className="statement-money-grid">{[['Estimated Revenue', income(calculation)], ['Bonuses / credits', totals.creditsCents], ['Toll expenses', totals.tollExpensesCents], ['Lease deductions', totals.leaseCents], ['Reported deductions', totals.deductionsCents], [released ? 'Released VDP amount' : calculation.status === 'ready' ? 'Calculated VDP amount' : 'Subtotal before gaps', released ? statement.review?.amountCents : calculation.knownSubtotalCents]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{money(value)}</strong>{label === 'Toll expenses' && statement.financial?.tollCoverage?.status === 'partial' && <small className="statement-partial">Partial coverage</small>}</div>)}</div>
    {statement.recipientSections.map(section => <section className="statement-recipient-section" key={`${section.payee.type}:${section.payee.id}`}><h3>{section.payee.name} · {section.payee.type === 'operator' ? 'Independent operator' : 'Provider'}</h3><p>{date(section.servicePeriod.from)} – {date(section.servicePeriod.to)}</p><Division13Statement statement={{ ...section, status: statement.status, payeeTransition: null }} date={date} money={money} showGapList={showGapList} embedded /></section>)}
  </article>;
  return <article ref={report} className="statement-document division13-report" aria-label={`Statement for ${provider.name}`}>
    {!embedded && <header className="statement-masthead"><div><div className="statement-eyebrow">DIVISION 13 / VENDOR STATEMENT</div><h2>Vendor pay cycle</h2><h3>{provider.name}</h3></div><div className="statement-identity"><StatementBrand /><span className="statement-draft">{released ? `Released VDP · v${statement.version}` : 'Current draft'}</span></div></header>}
    {!embedded && <dl className="statement-period"><div><dt>Service period</dt><dd>{date(cycle.startDate)} - {date(cycle.endDate)}</dd></div><div><dt>Submission closes</dt><dd>{date(cycle.submissionCloseDate)}</dd></div><div><dt>Scheduled remittance</dt><dd>{date(cycle.remittanceDate)}</dd></div></dl>}
    {statement.payeeTransition && <p className="statement-detail">{statement.payeeTransition.operatorName} operated independently before {statement.payeeTransition.providerName} service began on {date(statement.payeeTransition.effectiveFrom)}. This statement covers only the named recipient’s service.</p>}
    <div className="statement-money-grid">{[['Estimated Revenue', income(calculation)], ['Bonuses / credits', totals.creditsCents], ['Toll expenses', totals.tollExpensesCents], ['Lease deductions', totals.leaseCents], ['Reported deductions', totals.deductionsCents], [embedded ? 'Section subtotal' : released ? 'Released VDP amount' : calculation.status === 'ready' ? 'Calculated VDP amount' : 'Subtotal before gaps', released && !embedded ? statement.review?.amountCents : calculation.knownSubtotalCents]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{money(value)}</strong>{label === 'Toll expenses' && statement.financial?.tollCoverage?.status === 'partial' && <small className="statement-partial">Partial coverage</small>}{label === 'Estimated Revenue' && !calculation.incentiveComplete && calculation.tui && <small className="statement-partial">TUI pending</small>}</div>)}</div>
    <StatementOpportunity statement={statement} money={money} date={date} />
    <StatementHoursReconciliation weekly={weekly} date={date} />
    <section className="statement-section"><h4>Weekly TUI and tier</h4><Table columns={['Week', 'Contracted hours', 'Holiday hours', 'Adjusted target', 'Actual TUI hours', 'TUI %', 'Tier', 'Completed trips', 'Estimated Revenue']}>
      {weekly.map(week => <tr key={week.from}><th>{date(week.from)}</th><td>{number(week.holiday?.originalHours ?? week.contractedHours)}</td><td>{week.holiday ? number(week.holiday.excludedHours) : '-'}</td><td>{number(week.contractedHours)}</td><td>{number(week.tui?.hours)}</td><td>{Number.isFinite(week.attainment) ? `${number(week.attainment * 100)}%` : 'Pending'}</td><td>{week.tier}</td><td>{number(week.summary.completedTrips, 0)}</td><td>{money(income(week.calculation))}</td></tr>)}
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
      const service = calculation.tui?.rows.filter(row => row.operatorId === operator.id) || [];
      const ownTrips = trips.filter(row => row.operatorId === operator.id);
      const dates = [...new Set(ownTrips.map(row => row.date))].sort();
      return <details className="statement-operator-detail" key={operator.id}><summary>{operator.name} / Operator detail</summary><div className="operator-print-heading">{operator.name} / Operator detail</div>
        <section className="statement-section"><h4>Daily TUI hours</h4><Table columns={['Service date', 'Route', 'Scheduled window', 'Pullout', 'Pullin', 'TUI hours', 'Status']}>
          {service.map((row, index) => <tr key={index}><th>{date(row.date)}</th><td>{row.route}</td><td>{row.scheduledStartTime || '-'} - {row.scheduledEndTime || '-'}</td><td>{clock(row.actualStartAt, row.timezone)}</td><td>{clock(row.actualEndAt, row.timezone)}</td><td>{number(row.hours)}</td><td>{row.reason?.replace(/\battendance\b/gi, 'service hours') || 'Complete'}</td></tr>)}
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
