import ContractTable, { ContractRow } from './ContractTable';
import FuelSettings from './FuelSettings';
import TuiSettings, { legacyTuiRate } from './TuiSettings';
import ContractCoreSettings from './ContractCoreSettings';
import ContractRoutePicker from './ContractRoutePicker';

const methods = { hour: 'Per system utilization hour', trip: 'Per completed trip', distance: 'Trip mileage bands', 'online hour': 'Uber online-hour estimate', review: 'Contract rules need configuration' };

export default function ProfileContractFields({ draft, setDraft, term, rateField, isSchedule, today, fuelBenchmarks, divisionId, on, onSessionExpired, preparing = false, routeOptions, onRefreshRoutes, orionTarget = false, compassTarget = false }) {
  const distanceTui = isSchedule && draft.terms.tuiMode === 'tui' && draft.terms.tui?.method === 'distance_bands';
  const rateRow = (rate, index) => <ContractRow key={index} label={rate.label}>
    <div className="contract-rate-value"><span aria-hidden="true">$</span><input aria-label={`Rate ${index + 1} amount`} inputMode="decimal" pattern="[0-9]{1,6}([.][0-9]{1,2})?" placeholder="Not set" value={rate.amount} onChange={(event) => rateField(index, 'amount', event.target.value)} /><span className="contract-rate-unit">/ {rate.unit}</span></div>
  </ContractRow>;
  return <>
    <ContractTable label={isSchedule ? 'Schedule A fields' : 'Service agreement fields'}>
      {!preparing && <ContractRow label="Effective from">{(id) => <input aria-labelledby={id} className="contract-date-input" type="date" min={today} max="2100-12-31" required value={draft.effectiveFrom} onChange={(event) => setDraft({ ...draft, effectiveFrom: event.target.value })} />}</ContractRow>}
      <ContractRow label={isSchedule ? 'Payment basis' : 'Agreement type'}><span className="contract-fixed-value">{isSchedule && <>{methods[draft.terms.rules.model]} <span aria-hidden="true">·</span> </>}{draft.terms.tuiMode === 'tui' ? 'TUI' : 'Non-TUI'}{isSchedule && draft.terms.rules.model === 'distance' && <span className="contract-mileage-bands">Base through {draft.terms.rules.baseMiles} mi; middle through {draft.terms.rules.flatMiles} mi</span>}</span></ContractRow>
      {isSchedule ? draft.terms.rates.map((rate, index) => distanceTui && (rolesInTiers.includes(rate.role) || legacyTuiRate(rate)) ? null : rateRow(rate, index)) : !preparing && <ContractRow label="Service terms">{(id) => <textarea aria-labelledby={id} rows="3" maxLength="4000" placeholder="Enter the agreed service terms" value={draft.terms.notes} onChange={(event) => term('notes', event.target.value)} />}</ContractRow>}
      {!preparing && <ContractRow label="Change note">{(id) => <input aria-labelledby={id} required maxLength="500" placeholder="e.g. Initial rates or annual increase" value={draft.reason} onChange={(event) => setDraft({ ...draft, reason: event.target.value })} />}</ContractRow>}
    </ContractTable>
    {isSchedule && draft.terms.tuiMode === 'tui' && <TuiSettings value={draft.terms.tui} onChange={(value) => term('tui', value)} rules={draft.terms.rules} rates={draft.terms.rates} rateField={rateField} editBase lockStructure />}
    {isSchedule && preparing && routeOptions?.applicable ? <ContractRoutePicker options={routeOptions} value={draft.routeIds} onChange={routeIds => setDraft(previous => ({ ...previous, routeIds }))} onRefresh={onRefreshRoutes} />
      : isSchedule && !preparing && draft.terms.tuiMode === 'tui' && !draft.terms.uberStandards && draft.terms.rules.model !== 'online hour' && <ContractCoreSettings value={draft.terms.contractCore} onChange={value => term('contractCore', value)} orionTarget={orionTarget} compassTarget={compassTarget} />}
    {isSchedule && <details className="contract-extra"><summary>Fuel reimbursement <span>{draft.terms.fuel.mode === 'off' ? 'Off' : draft.terms.fuel.mode === 'fixed' ? 'Fixed per trip' : draft.terms.fuel.mode === 'trip' ? 'Per trip' : 'In-service mileage'}</span></summary>
      <FuelSettings compact value={draft.terms.fuel} onChange={(value) => term('fuel', value)} benchmarks={fuelBenchmarks} divisionId={divisionId} on={on} onSessionExpired={onSessionExpired} />
    </details>}
    {draft.terms.uberStandards && <details className="contract-extra"><summary>Uber contract requirements</summary><ContractTable label="Uber contract requirements">{draft.terms.uberStandards.map((rule, index) => <ContractRow key={index} label={rule.label}>{(id) => <textarea aria-labelledby={id} rows="2" required maxLength="1000" value={rule.requirement} onChange={(event) => term('uberStandards', draft.terms.uberStandards.map((row, i) => i === index ? { ...row, requirement: event.target.value } : row))} />}</ContractRow>)}</ContractTable></details>}
  </>;
}
const rolesInTiers = ['core', 'middle_band', 'excess_mile'];
