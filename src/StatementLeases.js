export default function StatementLeases({ lease, money, date }) {
  if (!lease) return null;
  return <section className="statement-section"><h4>Lease deductions</h4>
    <div className="statement-table-scroll"><table className="statement-table"><thead><tr><th>Week</th><th>Weekly charge</th><th>Deduction</th><th>Status</th></tr></thead>
      <tbody>{lease.rows.map((row) => <tr key={row.from}><th>{date(row.from)} – {date(row.through)}</th><td>{money(row.weeklyAmountCents)}</td><td>{money(row.amountCents)}</td><td>{row.status === 'pending' ? row.reason : <><small className="statement-commitment">{row.status === 'no_charge' ? 'No charge for this week' : 'Deducted once'}{row.leaseStart ? ` · Lease from ${date(row.leaseStart)}${row.leaseEnd ? ` through ${date(row.leaseEnd)}` : ''}` : ''}</small>{row.status === 'no_charge' && row.basis === 'Explicit zero lease rate' && <small className="statement-partial">Orion reports a zero lease rate</small>}</>}</td></tr>)}</tbody>
    </table></div>
  </section>;
}
