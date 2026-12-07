import React from 'react';

export default function StatementSchedule({ weekly }) {
  const groups = new Map();
  for (const week of weekly) for (const row of (week.operationsSchedule || week.commitment)?.rows || []) {
    const key = JSON.stringify([row.operatorId, row.operatorName, row.route, row.startTime, row.endTime]);
    if (!groups.has(key)) groups.set(key, { ...row, key, dates: new Set() });
    groups.get(key).dates.add(row.date);
  }
  const rows = [...groups.values()].sort((a, b) => (a.operatorName || '').localeCompare(b.operatorName || '') || (a.route || '').localeCompare(b.route || ''));
  if (!rows.length) return null;
  return <section className="statement-section statement-schedule"><h4>Scheduled hours</h4>
    <div className="statement-table-scroll"><table className="statement-table"><thead><tr>
      {['Operator', 'Route', 'Scheduled days', 'Start', 'End'].map(label => <th key={label}>{label}</th>)}
    </tr></thead><tbody>{rows.map(row => <tr key={row.key}>
      <th>{row.operatorName || 'Unassigned operator'}</th><td>{row.route}</td>
      <td>{[...row.dates].sort().map(value => <span className="schedule-date" key={value}>{new Date(value + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}</span>)}</td>
      <td>{row.startTime || 'Unavailable'}</td><td>{row.endTime || 'Unavailable'}</td>
    </tr>)}</tbody></table></div>
  </section>;
}
