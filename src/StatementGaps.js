import React, { useState } from 'react';
import StatementGapDownload from './StatementGapDownload';
import { reportText } from './reportText';

export default function StatementGaps({ gaps = [], onResolve, can = () => false, initialQuery = '', divisionCode, statement }) {
  const [query, setQuery] = useState(initialQuery);
  const [page, setPage] = useState(1);
  if ((divisionCode || statement?.division?.code) === 'DIV_13') return gaps.length ? <StatementGapDownload key={statement?.id || 'preview'} statement={statement} gaps={gaps} /> : null;
  const rows = gaps.flatMap(gap => (gap.records?.length ? gap.records : [{}]).map((record, index) => ({ gap, record, key: `${gap.code}:${index}` })));
  const filtered = rows.filter(({ gap, record }) => [record.tripId, record.reference, record.date, record.through, record.operatorName, record.providerName, record.route, reportText(record.field), reportText(record.reason || gap.message)].filter(Boolean).join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const pages = Math.max(1, Math.ceil(filtered.length / 25)), current = Math.min(page, pages);
  return <div className="statement-gap-list">
    {(rows.length > 10 || initialQuery) && <label className="statement-gap-search">Find a trip, transaction, operator or date<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} /></label>}
    <div className="statement-table-scroll"><table className="statement-table statement-gap-table"><thead><tr><th>Trip / duty / transaction</th><th>Problem</th><th>Next step</th></tr></thead><tbody>
      {filtered.slice((current - 1) * 25, current * 25).map(({ gap, record, key }) => {
        const allowed = onResolve && ((gap.destination === 'contracting' && can('contracts.view')) || (gap.destination === 'calculation' && can('engines.view')) || (gap.destination === 'assets' && can('assets.view')));
        return <tr key={key}><th scope="row">{record.tripId ? `Trip ${record.tripId}` : record.route ? `Route ${record.route}` : reportText(record.field) || record.providerName || 'Statement'}
          {record.reference && <small>{record.reference}</small>}
          {record.date && <small>{record.date}{record.through && record.through !== record.date ? ` – ${record.through}` : ''}</small>}
          {record.operatorName && <small>{record.unconfirmedOperator ? 'Operator unconfirmed' : record.operatorName}{record.tripId && record.route ? ` · Route ${record.route}` : ''}</small>}
          {record.vehicleNames && <small>Vehicle {record.vehicleNames}</small>}
          {record.providerName && record.operatorName && <small>{record.providerName}</small>}
        </th><td>{reportText(record.reason || gap.message)}{Number.isSafeInteger(record.amountCents) && <small>{(record.amountCents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })} {record.treatment}</small>}{!gap.records?.length && gap.count > 1 && <small>{gap.count} affected records / periods</small>}</td>
          <td>{reportText(gap.action)}{allowed && <div><button type="button" onClick={() => onResolve(gap.destination, Object.keys(record).length ? record : undefined)}>Open {gap.destination === 'assets' ? record.operatorId ? record.reference ? 'operator adjustments' : 'operator activity' : 'reporting' : gap.destination === 'contracting' ? 'profile setup' : 'engine'}</button></div>}</td></tr>;
      })}
    </tbody></table></div>
    {!filtered.length && <p>No matching items.</p>}
    {pages > 1 && <div className="statement-gap-pages"><button disabled={current === 1} onClick={() => setPage(current - 1)}>Previous items</button><span>{(current - 1) * 25 + 1}–{Math.min(current * 25, filtered.length)} of {filtered.length}</span><button disabled={current === pages} onClick={() => setPage(current + 1)}>Next items</button></div>}
  </div>;
}
