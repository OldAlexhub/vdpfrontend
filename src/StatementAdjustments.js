import React from 'react';

export default function StatementAdjustments({ adjustments, financial, date, money, divisionCode }) {
  const compact = divisionCode === 'DIV_13';
  const pending = financial.ownershipRecords || [];
  const rows = [...adjustments, ...pending.map(row => ({ ...row, pending: 'provider' })),
    ...(financial.reviewRecords || []).map(row => ({ ...row, pending: 'matching' }))];
  const reviewCount = (financial.sourceReview || 0) + (financial.missingIdentity || 0);
  return <section className="statement-section"><h4>Bonuses, tolls & other adjustments</h4>
    {financial.sourceNotices?.length > 0 && <details className="statement-source-coverage"><summary>Warehouse source coverage</summary>
      {financial.sourceNotices.map(notice => <p key={notice}>{notice}</p>)}
    </details>}
    {rows.length > 0 ? <div className="statement-table-scroll"><table className="statement-table"><thead><tr>
      {['Date / report period', compact ? 'Operator / vehicle' : 'Operator', 'Category', 'Treatment', 'Amount', ...(!compact ? ['Note'] : [])].map(label => <th key={label} scope="col">{label}</th>)}
    </tr></thead><tbody>{rows.map(row => <tr key={`${row.pending ? 'pending:' : ''}${row.id}`}>
      <td>{row.periodStart ? `${date(row.periodStart)} – ${date(row.periodEnd)}` : date(row.date)}</td>
      <th scope="row">{row.unconfirmedOperator ? compact ? null : 'Unconfirmed' : row.operatorName}{compact && row.vehicleNames && <small className="statement-detail">Vehicle {row.vehicleNames}</small>}</th><td>{compact && row.category === 'tolls' ? 'Toll' : row.type || row.category}{!compact && row.reference && <small className="statement-detail">{row.reference}</small>}</td>
      <td className="statement-treatment">{row.treatment}{row.pending && <small className="statement-partial">{compact ? 'Unresolved' : row.pending === 'provider' ? 'Excluded — provider match unresolved' : 'Excluded — matching unresolved'}</small>}</td>
      <td className="statement-amount">{money(row.amountCents)}</td>{!compact && <td>{row.description || '—'}{row.vehicleNames && <small className="statement-detail">Vehicle {row.vehicleNames}</small>}{row.pending && <small className="statement-partial">{row.reason}</small>}</td>}
    </tr>)}</tbody></table></div> : <p className="statement-empty">{financial.status !== 'available' ? 'Financial adjustments are temporarily unavailable.'
      : reviewCount ? `${reviewCount} adjustments need resolution. See Items to resolve.` : financial.sourceNotices?.length ? 'No adjustments reported in the available feeds for this period.' : 'No adjustments reported for this period.'}</p>}
  </section>;
}
