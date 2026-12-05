import './TuiSettings.css';

const amount = (cents) => Number.isInteger(cents) ? (cents / 100).toFixed(2) : '';
const fields = ['baseCents', 'middleCents', 'mileCents'];
const roles = ['core', 'middle_band', 'excess_mile'];
export const tuiDraft = (value) => value ? { ...value, tiers: value.tiers.map((tier) => ({ ...tier, ...Object.fromEntries(fields.map((key) => [key, amount(tier[key])])) })) } : undefined;
export const tuiPayload = (value) => value ? { ...value, tiers: value.tiers.map((tier) => ({ ...tier, ...Object.fromEntries(fields.map((key) => [key, tier[key] === '' ? null : Math.round(Number(tier[key]) * 100)])) })) } : undefined;
export const legacyTuiRate = (rate) => rate.role === 'incentive' || (rate.role === 'reference' && /top.?up/i.test(rate.label));

export function TuiHistory({ value }) {
  if (!value) return null;
  return <div className="tui-history"><p>TUI {value.enabled ? 'on' : 'off'}{!value.enabled && ' · Tier values retained'}</p>{value.method === 'distance_bands' && <div className="tui-table-scroll"><table className="tui-tier-table" aria-label="Saved TUI tiers"><thead><tr><th>Minimum TUI</th><th>Base-mile fare</th><th>Middle-mile fare</th><th>Excess / mile</th></tr></thead><tbody>{value.tiers.map((tier, index) => <tr key={index}><th>{tier.minPercent}%</th>{fields.map((key) => <td key={key}>{tier[key] === null ? 'Not set' : `$${amount(tier[key])}`}</td>)}</tr>)}</tbody></table></div>}</div>;
}

export default function TuiSettings({ value, onChange, rules, rates, rateField, editBase = false, lockStructure = false }) {
  if (!value) return <p className="contract-table-note" role="status">Restart the Compass Finance API and refresh to load the TUI controls.</p>;
  const distance = value.method === 'distance_bands';
  const input = (label, current, change) => <input aria-label={label} inputMode="decimal" pattern="[0-9]{1,6}([.][0-9]{1,2})?" placeholder="Not set" value={current} onChange={(event) => change(event.target.value)} />;
  return <section className="tui-settings" aria-label="TUI settings">
    <label className="tui-toggle"><input type="checkbox" checked={value.enabled} onChange={(event) => onChange({ ...value, enabled: event.target.checked })} />Apply TUI<span>{value.enabled ? 'On' : 'Off'}</span></label>
    {!lockStructure && (rules.model === 'distance' || distance) && <label className="tui-method">TUI rate method<select value={value.method} onChange={(event) => onChange({ ...value, method: event.target.value, tiers: event.target.value === 'rate' ? [] : [90, 98].map((minPercent) => ({ minPercent, baseCents: '', middleCents: '', mileCents: '' })) })}><option value="rate">Flat top-up rate</option><option value="distance_bands" disabled={rules.model !== 'distance'}>Total fares by mileage tier</option></select></label>}
    {distance && <div className="tui-table-scroll"><table className="tui-tier-table" aria-label="TUI tiers">
      <thead><tr><th scope="col">Qualifying TUI</th><th scope="col">0–{rules.baseMiles} mi<br /><small>$ / trip</small></th><th scope="col">Over {rules.baseMiles}–{rules.flatMiles} mi<br /><small>$ / trip</small></th><th scope="col">Each mi over {rules.flatMiles}<br /><small>$ / mile</small></th></tr></thead>
      <tbody><tr><th scope="row">Base / TUI off<br /><small>Below {value.tiers[0]?.minPercent}%</small></th>{roles.map((role, column) => {
        const index = rates.findIndex((rate) => rate.role === role), rate = rates[index];
        return <td key={role}>{editBase && rate ? input(`Base ${['trip fare', 'middle-mile fare', 'excess-mile rate'][column]}`, rate.amount, (next) => rateField(index, 'amount', next)) : rate?.amount ? `$${rate.amount}` : 'Not set'}</td>;
      })}</tr>
      {value.tiers.map((tier, index) => <tr key={index}><th scope="row">{lockStructure ? `${tier.minPercent}%` : <input aria-label={`Tier ${index + 1} minimum percent`} type="number" min="0.01" max="100" step="0.01" required value={tier.minPercent} onChange={(event) => onChange({ ...value, tiers: value.tiers.map((row, i) => i === index ? { ...row, minPercent: Number(event.target.value) } : row) })} />} – {value.tiers[index + 1] ? `<${value.tiers[index + 1].minPercent}%` : '100%'}</th>{fields.map((key, column) => <td key={key}>{input(`Tier ${index + 1} ${['trip fare', 'middle-mile fare', 'excess-mile rate'][column]}`, tier[key], (next) => onChange({ ...value, tiers: value.tiers.map((row, i) => i === index ? { ...row, [key]: next } : row) }))}</td>)}</tr>)}
      </tbody>
    </table></div>}
    <p className="contract-table-note">{value.enabled ? 'Only logged-in time within the scheduled window counts toward TUI.' : 'TUI is off. All tier values stay saved; base rates apply.'}{distance && ' Tier fares are total rates, not amounts to add to base pay.'}{distance && !lockStructure && ' Flat top-up reference rows are not used with mileage tiers.'} Changes start on the effective date.</p>
  </section>;
}
