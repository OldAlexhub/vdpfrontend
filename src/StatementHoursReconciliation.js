export default function StatementHoursReconciliation({ weekly = [], date }) {
  const rows = weekly.filter(week => week.commitment?.compassComparison
    && (week.commitment.compassComparison.status !== 'matching' || Number.isFinite(week.commitment.compassComparison.signedHours) || week.commitment.signedSchedule || week.commitment.correction));
  if (!rows.length) return null;
  const hours = value => Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 6 }) : 'Unavailable';
  return <section className="statement-section statement-hours-reconciliation" aria-label="Compass contracted hours reconciliation">
    <h4>{rows.some(row => row.commitment.compassComparison.status === 'unavailable') ? 'Compass contracted hours need review' : 'Contracted hours and Compass assignment'}</h4>
    <div className="statement-table-scroll"><table className="statement-table"><thead><tr>{['Week', 'Signed hours', 'Compass Monday hours', 'Applied hours', 'Difference', 'Reason / reference'].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map(week => { const { compassComparison: check, amendment, correction, signedSchedule } = week.commitment;
        const signed = check.signedHours ?? correction?.hours ?? check.enteredHours ?? amendment?.weeklyHours ?? signedSchedule?.weeklyHours;
        return <tr key={week.from}>
        <th>{date(week.from)}</th><td>{Number.isFinite(signed) ? hours(signed) : 'No signed hours on record'}</td>
        <td>{check.status === 'awaiting_assignment' ? 'Awaiting Compass assignment' : hours(check.hours)}{Number.isFinite(check.hours) && Number.isFinite(check.breakRule?.minutes) && <small className="statement-commitment">{hours(check.breakRule.minutes)} min lunch per scheduled duty</small>}</td>
        <td>{hours(week.holiday?.originalHours ?? correction?.hours ?? (check.signedHours == null && check.enteredHours == null ? amendment?.weeklyHours : null) ?? week.contractedHours)}</td>
        <td>{check.status === 'awaiting_assignment' ? '—' : check.status === 'unavailable' ? 'Cannot reconcile' : `${check.differenceHours > 0 ? '+' : ''}${hours(check.differenceHours)}`}
          {check.differenceBasis && Number.isFinite(check.differenceHours) && <small className="statement-commitment">{check.differenceBasis === 'applied' ? 'Applied' : 'Signed'} − Compass</small>}</td>
        <td>{correction?.reason || amendment?.reason || (signedSchedule && `Signed ${date(signedSchedule.effectiveFrom)}`)}{(check.status === 'unavailable' || check.linkedAssignment) && check.reason && <small className="statement-partial">{check.reason}</small>}</td>
      </tr>; })}</tbody></table></div>
  </section>;
}
