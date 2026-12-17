export default function StatementHoursReconciliation({ weekly = [], date }) {
  const rows = weekly.filter(week => week.commitment?.compassComparison
    && (week.commitment.compassComparison.status !== 'matching' || week.commitment.signedSchedule || week.commitment.correction));
  if (!rows.length) return null;
  const hours = value => Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 6 }) : 'Unavailable';
  return <section className="statement-section statement-hours-reconciliation" aria-label="Compass contracted hours reconciliation">
    <h4>{rows.some(row => row.commitment.compassComparison.status === 'unavailable') ? 'Compass contracted hours need review' : 'Contracted hours and Compass assignment'}</h4>
    <div className="statement-table-scroll"><table className="statement-table"><thead><tr>{['Week', 'Signed hours', 'Compass Monday hours', 'Applied hours', 'Difference', 'Reason / reference'].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map(week => { const { compassComparison: check, amendment, correction, signedSchedule } = week.commitment; return <tr key={week.from}>
        <th>{date(week.from)}</th><td>{signedSchedule ? hours(signedSchedule.weeklyHours) : 'No signed hours on record'}</td>
        <td>{hours(check.hours)}{Number.isFinite(check.hours) && Number.isFinite(check.breakRule?.minutes) && <small className="statement-commitment">{hours(check.breakRule.minutes)} min lunch per scheduled duty</small>}</td>
        <td>{hours(week.holiday?.originalHours ?? correction?.hours ?? amendment?.weeklyHours ?? week.contractedHours)}</td>
        <td>{check.status === 'unavailable' ? 'Cannot reconcile' : `${check.differenceHours > 0 ? '+' : ''}${hours(check.differenceHours)}`}
          {check.differenceBasis && check.status !== 'unavailable' && <small className="statement-commitment">{check.differenceBasis === 'signed' ? 'Signed' : 'Applied'} − Compass</small>}</td>
        <td>{correction?.reason || amendment?.reason || (signedSchedule && `Signed ${date(signedSchedule.effectiveFrom)}`)}{(check.status === 'unavailable' || check.linkedAssignment) && check.reason && <small className="statement-partial">{check.reason}</small>}</td>
      </tr>; })}</tbody></table></div>
  </section>;
}
