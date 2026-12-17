import React from 'react';
import ContractTable, { ContractRow } from './ContractTable';

export const coreDraft = value => ({ weeklyHours: value?.weeklyHours ?? '', timezone: value?.timezone || '', routes: (value?.routes || []).map(row => ({ ...row, days: row.days.join(', ') })) });
export const corePayload = value => value ? ({ weeklyHours: value.weeklyHours === '' ? null : Number(value.weeklyHours), timezone: value.timezone,
  routes: value.routes.map(row => ({ ...row, days: row.days.split(/[\s,]+/).filter(Boolean).map(day => day.toUpperCase()) })) }) : undefined;

export function ContractCoreSummary({ value }) {
  if (!value?.routes?.length && value?.weeklyHours == null) return null;
  return <div className="contract-core-summary">{value.weeklyHours !== undefined && <p><strong>Contracted core: {value.weeklyHours ?? 'Not entered'} hours / week</strong> total for this payee</p>}
    <div className="tui-table-scroll"><table className="tui-tier-table"><thead><tr><th>Route / incentive ID</th><th>Days</th><th>Window ({value.timezone})</th></tr></thead><tbody>
      {(value.routes || []).map((row, index) => <tr key={index}><th>{row.route}</th><td>{row.days.join(', ')}</td><td>{row.start} - {row.end}</td></tr>)}
    </tbody></table></div></div>;
}

export default function ContractCoreSettings({ value, onChange, orionTarget = false, compassTarget = false, routesOnly = false }) {
  if (!value) return null;
  const field = (index, key, next) => onChange({ ...value, routes: value.routes.map((row, i) => i === index ? { ...row, [key]: next } : row) });
  return <section className="tui-settings" aria-label="Contracted core hours">
    <h5>{routesOnly ? `Contracted route windows (${value.timezone})` : 'Contracted core hours & route windows'}</h5>
    {compassTarget ? <p>Financials and statements use the Compass assignment at Monday midnight, less scheduled lunch. The target stays fixed through Sunday. You can enter hours before assignment. Finance flags differences once Compass has assigned routes.</p> : orionTarget && <p>Provider statements use Orion’s weekly contracted hours unless an hours amendment applies. Changes apply from the following Monday for Orion, or the effective Monday recorded on the amendment. The Schedule A hours below remain an agreement reference.</p>}
    {!routesOnly && <ContractTable label="Contracted hours fields">
      <ContractRow label={orionTarget || compassTarget ? 'Schedule A hours (reference)' : 'Weekly core hours'}><input aria-label={orionTarget || compassTarget ? 'Schedule A weekly hours reference' : 'Contracted weekly core hours'} type="number" min="0" max="100000" step="0.01" placeholder="From Schedule A" value={value.weeklyHours} onChange={event => onChange({ ...value, weeklyHours: event.target.value })} /></ContractRow>
      <ContractRow label="Contract timezone"><input aria-label="Contract timezone" placeholder="e.g. America/Chicago" value={value.timezone} onChange={event => onChange({ ...value, timezone: event.target.value })} /></ContractRow>
    </ContractTable>}
    <div className="tui-table-scroll contract-core-scroll"><table className="tui-tier-table contract-core-routes" aria-label="Contracted route windows"><colgroup><col className="core-route-id" /><col className="core-route-days" /><col className="core-route-time" /><col className="core-route-time" /><col className="core-route-action" /></colgroup><thead><tr><th>Route / incentive ID</th><th>Days</th><th>Start</th><th>End</th><th /></tr></thead><tbody>
      {value.routes.map((row, index) => <tr key={index}><td><input aria-label={`Contract route ${index + 1}`} maxLength="80" required value={row.route} onChange={event => field(index, 'route', event.target.value)} /></td>
        <td><input aria-label={`Contract days ${index + 1}`} placeholder="MON, TUE, WED, THU, FRI" required value={row.days} onChange={event => field(index, 'days', event.target.value)} /></td>
        <td><input aria-label={`Contract start ${index + 1}`} type="time" required value={row.start} onChange={event => field(index, 'start', event.target.value)} /></td>
        <td><input aria-label={`Contract end ${index + 1}`} type="time" required value={row.end} onChange={event => field(index, 'end', event.target.value)} /></td>
        <td><button type="button" aria-label={`Remove contract route ${index + 1}`} onClick={() => onChange({ ...value, routes: value.routes.filter((_, i) => i !== index) })}>Remove</button></td></tr>)}
    </tbody></table></div>
    <button type="button" disabled={value.routes.length >= 50} onClick={() => onChange({ ...value, routes: [...value.routes, { route: '', days: 'MON, TUE, WED, THU, FRI', start: '', end: '' }] })}>Add contracted route</button>
    
  </section>;
}
