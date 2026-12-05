export default function StatementFuel({ fuel, operators, statementDate, statementMoney }) {
  if (!fuel?.rows?.length) return null;
  return <section className="statement-section"><h4>Fuel reimbursement</h4>
    <p className="statement-caption">Published Monday price for each service week. Calculated fuel is included in the subtotal where available. Pending items remain excluded. {fuel.rounding}</p>
    <div className="statement-table-scroll"><table className="statement-table"><thead><tr>{['Week / operator', 'Benchmark / price', 'Threshold', 'Basis', 'Fuel amount'].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{fuel.rows.map((row, index) => <tr key={index}>
      <th scope="row">{statementDate(row.week)}<small className="statement-commitment">{operators.find((item) => item.id === row.operatorId)?.name || 'Unmatched operator'}</small></th>
      <td>{row.source ? <><a href={row.source.url} target="_blank" rel="noreferrer">EIA {row.source.label}</a><br />{row.price ? `$${row.price} / gallon` : 'Price unavailable'}</> : 'Benchmark unconfigured'}</td>
      <td>{row.comparison === 'gte' ? 'At least' : 'Above'} ${row.threshold}</td>
      <td>{row.quantity !== null && <>{row.quantity.toLocaleString('en-US', { maximumFractionDigits: 3 })} {row.mode === 'trip' ? 'completed trips' : `in-service miles / ${row.mpg} MPG`}<br /></>}{row.reason}</td>
      <td className="statement-amount">{statementMoney(row.amountCents)}</td>
    </tr>)}</tbody></table></div>
  </section>;
}
