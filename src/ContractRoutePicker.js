import { useState } from 'react';
import ContractTable, { ContractRow } from './ContractTable';

export default function ContractRoutePicker({ options, value = [], onChange, onRefresh }) {
  const [search, setSearch] = useState('');
  const routes = options.routes || [], selected = routes.filter(row => value.includes(row.id));
  const unavailable = value.length !== selected.length;
  const hours = selected.length && !unavailable && selected.every(row => Number.isFinite(row.weeklyMinutes)) ? Math.round(selected.reduce((sum, row) => sum + row.weeklyMinutes, 0) / 60 * 100) / 100 : null;
  const shown = routes.filter(row => `${row.route} ${row.days.join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <section className="contract-route-picker" aria-label="Select contracted routes">
    <h5>Contracted routes</h5>
    <ContractTable label="Contracted hours fields">
      <ContractRow label="Weekly core hours"><output aria-label="Weekly core hours">{hours === null ? '—' : hours.toLocaleString('en-US', { maximumFractionDigits: 2 })}</output></ContractRow>
      <ContractRow label="Time zone"><span>{options.timezone || 'Unavailable'}</span></ContractRow>
    </ContractTable>
    <div className="contracting-toolbar"><label>Find a route<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label><button type="button" onClick={onRefresh}>Refresh routes</button></div>
    {unavailable && <p role="alert">A selected schedule is no longer available. <button type="button" onClick={() => onChange(selected.map(row => row.id))}>Remove unavailable selections</button></p>}
    <div className="contract-table-scroll"><table className="contract-list" aria-label="Division Needs routes"><thead><tr><th>Select</th><th>Route</th><th>Days</th><th>Start</th><th>End</th><th>Weekly hours</th></tr></thead><tbody>
      {shown.map(row => <tr key={row.id}><td><input type="checkbox" aria-label={`Select route ${row.route}, ${row.days.join(', ')}, ${row.start} to ${row.end}`} checked={value.includes(row.id)}
        disabled={!options.timezone || row.weeklyMinutes === null || (!value.includes(row.id) && value.length >= 50)}
        onChange={event => onChange(event.target.checked ? [...value, row.id] : value.filter(id => id !== row.id))} /></td>
        <th scope="row">{row.route}</th><td>{row.days.join(', ')}</td><td>{row.start || 'Unavailable'}</td><td>{row.end || 'Unavailable'}{row.end < row.start && <small>Next day</small>}</td><td>{row.weeklyHours ?? 'Unavailable'}</td></tr>)}
    </tbody></table></div>
    {!routes.length && <p>No open route schedules in this division.</p>}
    {!!routes.length && !shown.length && <p>No matching routes.</p>}
  </section>;
}
