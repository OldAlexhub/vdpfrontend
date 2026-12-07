import React, { useId, useMemo, useState } from 'react';

const DAY = 86400000;
const dateValue = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? date : null;
};
const dateLabel = value => dateValue(value)?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) || 'Date unavailable';
const weekday = value => dateValue(value)?.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }) || '';
const clockMinutes = value => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value || '');
  return match && Number(match[1]) < 24 && Number(match[2]) < 60 ? Number(match[1]) * 60 + Number(match[2]) : null;
};
const clock = value => {
  const minutes = clockMinutes(value);
  if (minutes === null) return value || '—';
  const hour = Math.floor(minutes / 60), remainder = minutes % 60;
  return `${hour % 12 || 12}${remainder ? `:${String(remainder).padStart(2, '0')}` : ''} ${hour < 12 ? 'AM' : 'PM'}`;
};

function scheduleWeeks(weekly) {
  const weeks = new Map();
  for (const week of weekly) for (const row of (week.operationsSchedule || week.commitment)?.rows || []) {
    const date = dateValue(row.date);
    const from = date ? new Date(+date - ((date.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10) : '';
    if (!weeks.has(from)) weeks.set(from, { from, to: from ? new Date(+dateValue(from) + 6 * DAY).toISOString().slice(0, 10) : '', days: new Set(), operators: new Map() });
    const group = weeks.get(from), day = date ? row.date : '';
    group.days.add(day);
    const key = JSON.stringify([row.operatorId, row.operatorName, row.route]);
    if (!group.operators.has(key)) group.operators.set(key, { key, name: row.operatorName || 'Unassigned operator', route: row.route || '—', days: new Map() });
    const operator = group.operators.get(key);
    if (!operator.days.has(day)) operator.days.set(day, new Map());
    operator.days.get(day).set(JSON.stringify([row.startTime, row.endTime]), { start: row.startTime, end: row.endTime });
  }
  return [...weeks.values()].sort((a, b) => (a.from || '9999').localeCompare(b.from || '9999')).map(week => ({ ...week,
    label: week.from ? `${dateLabel(week.from)} – ${dateLabel(week.to)}` : 'Date unavailable',
    days: [...week.days].sort(), operators: [...week.operators.values()].sort((a, b) => a.name.localeCompare(b.name) || String(a.route).localeCompare(String(b.route), undefined, { numeric: true })),
  }));
}

export default function StatementSchedule({ weekly = [] }) {
  const weeks = useMemo(() => scheduleWeeks(weekly), [weekly]);
  const [selected, setSelected] = useState(null);
  const id = useId();
  if (!weeks.length) return null;
  const current = weeks.find(week => week.from === selected) || weeks[0];
  return <section className="statement-section statement-schedule" aria-labelledby={`${id}-heading`}>
    <div className="schedule-heading"><h4 id={`${id}-heading`}>Scheduled hours</h4>
      {weeks.length > 1 ? <div className="schedule-weeks" role="group" aria-label="Schedule week">{weeks.map((week, index) =>
        <button type="button" key={week.from} aria-pressed={week === current} aria-controls={`${id}-week-${index}`} onClick={() => setSelected(week.from)}>{week.label}</button>
      )}</div> : <span className="schedule-period">{current.label}</span>}
    </div>
    {weeks.map((week, index) => <div className="schedule-week" id={`${id}-week-${index}`} key={week.from} hidden={week !== current}>
      <h5 className="schedule-print-week">{week.label}</h5>
      <table className="statement-table schedule-calendar" aria-label={`Scheduled hours, ${week.label}`}>
        <thead><tr><th scope="col">Operator / route</th>{week.days.map(day => <th scope="col" key={day}>{weekday(day)}<span>{dateLabel(day)}</span></th>)}</tr></thead>
        <tbody>{week.operators.map(operator => <tr key={operator.key}>
          <th scope="row"><span className="schedule-operator">{operator.name}</span><span className="schedule-route">Route {operator.route}</span></th>
          {week.days.map(day => {
            const windows = [...(operator.days.get(day)?.values() || [])].sort((a, b) => (clockMinutes(a.start) ?? Infinity) - (clockMinutes(b.start) ?? Infinity));
            return <td key={day} className={windows.length ? '' : 'schedule-blank'}>
              <span className="schedule-mobile-day" aria-hidden="true">{weekday(day)} {dateValue(day)?.getUTCDate() || dateLabel(day)}</span>
              {windows.length ? windows.map((window, position) => <span className="schedule-window" key={position}>
                {clock(window.start)} <span className="schedule-time-divider">–</span> {clock(window.end)}
                {clockMinutes(window.start) !== null && clockMinutes(window.end) !== null && clockMinutes(window.end) < clockMinutes(window.start) && <small>Next day</small>}
              </span>) : <span aria-label="No scheduled window">—</span>}
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>)}
  </section>;
}
