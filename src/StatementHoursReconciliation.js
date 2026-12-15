export default function StatementHoursReconciliation({ weekly = [], date }) {
  const rows = weekly.filter(week => week.commitment?.compassComparison && week.commitment.compassComparison.status !== 'matching');
  if (!rows.length) return null;
  const hours = value => Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 6 }) : 'Unavailable';
  return <section className="statement-section statement-hours-reconciliation" aria-label="Compass contracted hours reconciliation">
    <h4>Compass contracted hours need review</h4>
    <p>The dated amendment controls this statement. Reconcile the difference with the Compass Monday master.</p>
    <div className="statement-table-scroll"><table className="statement-table"><thead><tr>{['Week', 'Compass Monday hours', 'Amended hours', 'Difference', 'Reason / reference'].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map(week => { const { compassComparison: check, amendment } = week.commitment; return <tr key={week.from}>
        <th>{date(week.from)}</th><td>{hours(check.hours)}</td><td>{hours(amendment.weeklyHours)}</td><td>{check.status === 'unavailable' ? 'Cannot reconcile' : `${check.differenceHours > 0 ? '+' : ''}${hours(check.differenceHours)}`}</td>
        <td>{amendment.reason}{check.status === 'unavailable' && <small className="statement-partial">{check.reason || 'The dated Compass master is unavailable.'}</small>}</td>
      </tr>; })}</tbody></table></div>
  </section>;
}
