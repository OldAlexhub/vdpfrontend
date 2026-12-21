import { useState } from 'react';
import { statementDate, statementMoney } from './StatementDocument';
import { reportText } from './reportText';
import './StatementIssues.css';

const destinations = {
  assets: ['assets.view', 'Open activity'],
  contracting: ['contracts.view', 'Open profile setup'],
  calculation: ['engines.view', 'Open engine'],
};

function issuesFor(row) {
  if (row.release?.current || ['released', 'approved'].includes(row.status)) return [];
  const gaps = [...row.readiness.gaps];
  if (row.hoursChanged || row.holidaysChanged || row.status === 'needs_refresh') {
    const changes = [row.hoursChanged && 'Schedule A terms or contracted hours', row.holidaysChanged && 'Holiday dates', row.incentiveChanged && 'Schedule A incentive rules'].filter(Boolean);
    gaps.unshift({ code: 'refresh', message: (changes.join(' and ') || 'Calculation inputs') + ' changed.',
      action: 'Refresh data to recalculate this draft.' });
  }
  return gaps;
}

function evidence(record, payee) {
  const dates = record.date && statementDate(record.date) +
    (record.through && record.through !== record.date ? ' – ' + statementDate(record.through) : '');
  const signedHours = record.enteredHours ?? record.signedHours;
  return [dates, record.payee?.id !== payee.id && record.payee?.name,
    record.unconfirmedOperator ? 'Operator unconfirmed' : record.operatorName,
    record.route && (/^\d/.test(record.route) ? 'Route ' + record.route : record.route),
    record.vehicleNames, record.field && reportText(record.field),
    Number.isInteger(record.expectedTrips) && Number.isInteger(record.matchedTrips) && record.matchedTrips + ' of ' + record.expectedTrips + ' trips matched',
    Number.isFinite(signedHours) && signedHours + ' signed hours',
    Number.isFinite(record.compassHours) && record.compassHours + ' Compass hours',
    Number.isFinite(record.contractedHours) && record.contractedHours + ' applied hours',
    record.reference, Number.isSafeInteger(record.amountCents) && statementMoney(record.amountCents),
  ].filter(Boolean).join(' · ');
}

function Issue({ gap, row, records, can, onResolve }) {
  const warning = gap.severity === 'warning';
  const [permission, label] = destinations[gap.destination] || [];
  const link = permission && onResolve && can(permission);
  const [expanded, setExpanded] = useState(false);
  return <div className="vdp-issue">
    <div className="vdp-issue-title">
      <span className={'vdp-status' + (warning ? '' : ' vdp-status-needs_data')}>{warning ? 'Warning' : 'Blocking'}</span>
      <strong>{reportText(gap.message)}</strong>
      {gap.count > 1 && <span className="vdp-subtle">{gap.count} affected</span>}
    </div>
    {gap.action && <p>{reportText(gap.action)}</p>}
    <ul>{records.slice(0, expanded ? records.length : 3).map(({ record, detail }, index) => {
      const reason = record.reason && record.reason !== gap.message && reportText(record.reason);
      if (!reason && !detail && !link) return null;
      return <li key={index}>
        <div>{detail && <strong>{detail}</strong>}{reason && <span>{reason}</span>}</div>
        {link && <button onClick={() => onResolve({ destination: gap.destination, cycle: row.cycle,
          payee: record.payee || gap.payee || row.payee, record })}>{label}</button>}
      </li>;
    })}</ul>
    {records.length > 3 && <button onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
      {expanded ? 'Show fewer records' : 'Show all ' + records.length + ' records'}
    </button>}
  </div>;
}

export default function StatementIssues({ rows, onOpen, onResolve, can, pending, failed }) {
  const [search, setSearch] = useState(''), [severity, setSeverity] = useState('all');
  const query = search.trim().toLowerCase();
  const groups = rows.map(row => ({ row, gaps: issuesFor(row) })).filter(group => group.gaps.length);
  const blocking = groups.filter(group => group.gaps.some(gap => gap.severity !== 'warning')).length;
  const visible = groups.map(({ row, gaps }) => {
    const matches = [];
    for (const gap of gaps) {
      const warning = gap.severity === 'warning';
      if (severity !== 'all' && warning !== (severity === 'warning')) continue;
      const matchGroup = [row.payee.name, gap.message, gap.action, gap.category].join(' ').toLowerCase().includes(query);
      const records = (gap.records?.length ? gap.records : [{}]).map(record => ({ record, detail: evidence(record, row.payee) }))
        .filter(({ record, detail }) => matchGroup || [detail, record.date, record.through, record.reason].join(' ').toLowerCase().includes(query));
      if (records.length) matches.push({ gap, records });
    }
    return { row, matches };
  }).filter(group => group.matches.length);

  return <section className="vdp-issues" aria-label="Statement issues">
    <h3>Issues by recipient</h3>
    <p className="vdp-subtle" role="status">{pending ? 'Checking this cycle…' : failed ? 'Refresh incomplete. Showing saved issues.'
      : !rows.length ? 'No VDPs found for this cycle.' : !groups.length ? 'No open issues for this cycle.'
      : blocking + ' of ' + rows.length + ' VDPs blocked. Warnings do not prevent review.'}</p>
    {!!groups.length && <div className="vdp-toolbar">
      <label>Search issues<input type="search" placeholder="Recipient, date, route or error" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <label>Severity<select value={severity} onChange={event => setSeverity(event.target.value)}>
        <option value="all">All issues</option><option value="blocking">Blocking only</option><option value="warning">Warnings only</option>
      </select></label>
    </div>}
    {visible.map(({ row, matches }) => <section className="vdp-issue-group" key={row.id} aria-label={row.payee.name}>
      <header><div><h4>{row.payee.name}</h4><span className="vdp-subtle">{row.payee.type === 'operator' ? 'Independent operator' : 'Provider'}</span></div>
        <button onClick={() => onOpen(row)}>Open VDP</button></header>
      {matches.map(({ gap, records }) => <Issue key={gap.code} gap={gap} row={row} records={records} can={can} onResolve={onResolve} />)}
    </section>)}
    {!!groups.length && !visible.length && <p>No issues match these filters.</p>}
  </section>;
}
