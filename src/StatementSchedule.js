import React from 'react';

export default function StatementSchedule({ weekly, date }) {
  const rows = weekly.flatMap(week => (week.operationsSchedule || week.commitment)?.source === 'operations' ? (week.operationsSchedule || week.commitment).rows || [] : [])
    .sort((a, b) => a.date.localeCompare(b.date) || a.route.localeCompare(b.route));
  if (!rows.length) return null;
  return <details className="statement-attendance"><summary>Review scheduled hours</summary>
    <p className="statement-caption">Dated warehouse schedules, including assigned duties without a trip report. Each duty counts once. Extra and off-duty assignments are excluded.</p>
    <div className="statement-table-scroll"><table className="statement-table"><thead><tr>
      {['Date / operator', 'Route', 'Scheduled window', 'Scheduled revenue hours', 'Source / review'].map(label => <th key={label}>{label}</th>)}
    </tr></thead><tbody>{rows.map(row => <tr key={row.key}>
      <th>{date(row.date)}<br />{row.operatorName}</th><td>{row.route}</td><td>{row.startTime || '—'} to {row.endTime || '—'}</td>
      <td>{Number.isFinite(row.hours) && !row.reason ? row.hours.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'}</td>
      <td>{row.reason || row.source}{row.ownershipEvidence && <small className="statement-commitment">{row.ownershipEvidence.source}</small>}</td>
    </tr>)}</tbody></table></div>
  </details>;
}
