export default function StatementLeases({ lease, money, date }) {
  if (!lease) return null;
  return <section className="statement-section"><h4>Lease deductions</h4>
    <div className="statement-table-scroll"><table className="statement-table"><thead><tr><th>Week</th><th>Weekly charge</th><th>Deduction</th><th>Source / status</th></tr></thead>
      <tbody>{lease.rows.map((row) => <tr key={row.from}><th>{date(row.from)} – {date(row.through)}</th><td>{money(row.weeklyAmountCents)}</td><td>{money(row.amountCents)}</td><td>{row.status === 'pending' ? row.reason : <>{row.source}<small className="statement-commitment">{row.status === 'no_charge' ? 'No charge for this week' : 'Deducted once'}{row.leaseStart ? ` · Lease from ${date(row.leaseStart)}${row.leaseEnd ? ` through ${date(row.leaseEnd)}` : ''}` : ''}</small></>}</td></tr>)}</tbody>
    </table></div><p className="statement-caption">Weekly charges come from the payee’s Orion lease records. Provider amounts are already totals; vehicle counts do not multiply them. Independent operators use their own recorded lease amount.{!lease.complete && ' Only supported charges are deducted; the affected weeks remain flagged below.'}</p>
  </section>;
}
