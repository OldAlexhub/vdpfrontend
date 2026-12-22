export default function StatementFuel({ fuel, operators, statementDate, statementMoney }) {
  if (!fuel?.rows?.length) return null;
  return <section className="statement-section"><h4>Fuel reimbursement</h4>
    
    <div className="statement-table-scroll"><table className="statement-table"><thead><tr>{['Date or week / operator', 'Benchmark / price', 'Threshold', 'Basis', 'Fuel amount'].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{fuel.rows.map((row, index) => <tr key={index}>
      <th scope="row">{statementDate(row.benchmark === 'AAA_ORLANDO_REGULAR' ? row.date : row.week)}<small className="statement-commitment">{operators.find((item) => item.id === row.operatorId)?.name || 'Unmatched operator'}</small></th>
      <td>{row.mode === 'fixed' ? 'Fixed fuel' : row.source ? <>{row.source.label}<br /><span>{row.price ? `$${row.price} / gallon` : 'Price unavailable'}</span></> : 'Benchmark unconfigured'}</td>
      <td>{row.mode === 'fixed' ? 'None' : (row.comparison === 'gte' ? 'At least $' : 'Above $') + row.threshold}</td>
      <td>{row.quantity !== null && <>{row.quantity.toLocaleString('en-US', { maximumFractionDigits: 3 })} {row.mode !== 'mileage' ? 'completed trips' : `in-service miles / ${row.mpg} MPG`}<br /></>}{row.reason}</td>
      <td className="statement-amount">{statementMoney(row.amountCents)}</td>
    </tr>)}</tbody></table></div>
  </section>;
}
