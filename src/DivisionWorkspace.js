import { dartServices } from './dartPrograms';
import StatementGaps from './StatementGaps';
import { usePermissions } from './Permissions';
import ContractBadge from './ContractBadge';
import ScreenBoundary from './ScreenBoundary';
import { lazy, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { Icon } from './ui';
import './DivisionWorkspace.css';

const CalculationEngine = lazy(() => import('./CalculationEngine'));
const Contracting = lazy(() => import('./Contracting'));
const StatementQueue = lazy(() => import('./StatementQueue'));
const Invoicing = lazy(() => import('./Invoicing'));

const count = (value) => value == null ? '—' : value.toLocaleString();
const percent = (value) => value == null ? '—' : `${(value * 100).toFixed(1)}%`;
const human = (value) => String(value || '').replaceAll('_', ' ');
const dateLabel = (value) => value ? new Date(`${value}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '—';
const initials = (value) => value.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('');
const periodQuery = (period) => period ? new URLSearchParams(period).toString() : '';

function useWarehouse(path, revision, onSessionExpired, enabled = true) {
  const [state, setState] = useState({ path: '', data: null, error: '', loading: true });
  useEffect(() => {
    if (!path || !enabled) return;
    const controller = new AbortController();
    setState((previous) => ({ path, data: previous.path === path ? previous.data : null, error: '', loading: true }));
    api(path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setState({ path, data, error: '', loading: false });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      if (error.status === 401) onSessionExpired();
      else setState((previous) => ({ ...previous, error: error.message, loading: false }));
    });
    return () => controller.abort();
  }, [path, revision, onSessionExpired, enabled]);
  return state.path === path ? state : { data: null, error: '', loading: true };
}

function LoadState({ state, retry, children }) {
  return <>
    {state.error && <div className="directory-error" role="alert"><div><strong>Could not refresh warehouse data.</strong><p>{state.error}{state.data && ' Showing the last loaded records.'}</p></div><button onClick={retry}>Try again</button></div>}
    {!state.data && state.loading && <div className="warehouse-loading" role="status"><Icon name="refresh" />Loading division records…</div>}
    {state.data && children(state.data)}
  </>;
}

function Status({ hasTripData }) { return <span className={`roster-status ${hasTripData ? '' : 'roster-inactive'}`}>{hasTripData ? 'Active' : 'Inactive'}</span>; }
function Empty({ children }) { return <div className="warehouse-empty">{children}</div>; }
function Info({ items }) { return <dl className="profile-info">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not reported'}</dd></div>)}</dl>; }

const hours = (value) => value == null ? '—' : value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const uberValue = (summary, field, format) => <>{format(summary.uber?.[field])}{summary.uber?.missingInputs?.[field] > 0 && <span title={`${summary.uber.missingInputs[field]} of ${summary.uber.records} driver-days lack valid inputs. Available records only.`} aria-label="Incomplete Uber metric coverage"> *</span>}</>;
function Metrics({ summary, uber = false }) {
  if (uber) return <><div className="performance-metrics uber-performance-metrics">{[['Completed trips', count(summary.completedTrips)], ['Online hours', uberValue(summary, 'totalSupplyHours', hours)], ['On-trip hours', uberValue(summary, 'onTripHours', hours)], ['Acceptance rate', uberValue(summary, 'acceptanceRate', percent)], ['Driver cancellation', uberValue(summary, 'cancellationRate', percent)], ['Vehicle utilization', uberValue(summary, 'vehicleUtilization', percent)]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong>{label === 'On-time performance' && summary.otpMissingRecords > 0 && <small>Partial - {count(summary.otpEligible)} eligible trips</small>}</div>)}</div></>;
  return <><div className="performance-metrics">
    {[['Completed trips', count(summary.completedTrips)], ['On-time performance', percent(summary.otpPct)], ['Late to first', count(summary.lateToFirst)], ['Late deploy', count(summary.lateDeploy)], ['Route closures', count(summary.closures)]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong>{label === 'On-time performance' && summary.otpMissingRecords > 0 && <small>Partial - {count(summary.otpEligible)} eligible trips</small>}</div>)}
  </div></>;
}

function SummaryCells({ summary, uber = false }) { return uber ? <><td>{count(summary.completedTrips)}</td><td>{uberValue(summary, 'totalSupplyHours', hours)}</td><td>{uberValue(summary, 'acceptanceRate', percent)}</td><td>{uberValue(summary, 'cancellationRate', percent)}</td><td>{uberValue(summary, 'vehicleUtilization', percent)}</td></> : <><td>{count(summary.completedTrips)}</td><td>{percent(summary.otpPct)}{(summary.otpEstimated || summary.otpMissingRecords > 0 || summary.otpRepairPendingTrips > 0) && <span title="Includes weighted percentages or incomplete OTP coverage; open the profile for details." aria-label="OTP coverage note"> *</span>}</td><td>{count(summary.lateToFirst)}</td><td>{count(summary.lateDeploy)}</td><td>{count(summary.closures)}</td></>; }
function SummaryHeaders({ uber = false }) { return uber ? <><th scope="col">Trips</th><th scope="col">Online hours</th><th scope="col">Acceptance</th><th scope="col">Driver cancellation</th><th scope="col">Utilization</th></> : <><th scope="col">Trips</th><th scope="col">OTP</th><th scope="col">Late to first</th><th scope="col">Late deploy</th><th scope="col">Closures</th></>; }

function DirectoryTable({ kind, records, onOpen, title, description, showProvider = true, activity: selectedActivity, onActivityChange, uber = false }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [localActivity, setLocalActivity] = useState('active');
  const activity = selectedActivity || localActivity;
  const activeCount = records.filter((record) => record.hasTripData).length;
  const activityRecords = records.filter((record) => Boolean(record.hasTripData) === (activity === 'active'));
  const filtered = activityRecords.filter((record) => [record.name, record.providerName, record.employeeId, record.plate].some((value) => String(value || '').toLowerCase().includes(query.toLowerCase().trim())));
  const pages = Math.max(1, Math.ceil(filtered.length / 25)), currentPage = Math.min(page, pages);
  return <section className="warehouse-panel">
    <div className="roster-toolbar"><div><h2>{title || kind[0].toUpperCase() + kind.slice(1)}</h2><p>{description || `${records.length} in this division`}</p></div><label className="roster-search"><Icon name="search" width="17" height="17" /><span className="sr-only">Search {kind}</span><input type="search" placeholder={`Search ${kind}`} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} /></label></div>
    <div className="asset-activity-tabs" role="group" aria-label={`${kind} activity`}>{[['active', 'Active', activeCount], ['inactive', 'Inactive', records.length - activeCount]].map(([key, label, total]) => <button key={key} aria-pressed={activity === key} onClick={() => { (onActivityChange || setLocalActivity)(key); setPage(1); }}>{label}<span>{total}</span></button>)}</div>
    
    
    {filtered.length ? <div className="warehouse-table-scroll" tabIndex="0" aria-label={`${kind} table`}><table className="warehouse-table"><thead><tr><th scope="col">{kind === 'providers' ? 'Provider' : kind === 'operators' ? 'Operator' : 'Vehicle'}</th>
      {kind === 'providers' ? <><th scope="col">Operators</th><th scope="col">Vehicles</th></> : showProvider && <th scope="col">Provider</th>}{kind === 'vehicles' && uber && <th scope="col">Reported operators</th>}
      {kind === 'vehicles' ? <><th scope="col">Make / model</th><th scope="col">Plate</th></> : <SummaryHeaders uber={uber} />}<th scope="col">Status</th>
    </tr></thead><tbody>{filtered.slice((currentPage - 1) * 25, currentPage * 25).map((record) => <tr key={record.id}><th scope="row"><button className="profile-link" onClick={() => onOpen(record.id)}>{record.name}<span aria-hidden="true">↗</span></button>{record.currentAssignment === false && <small>Activity during this period</small>}</th>
      {kind === 'providers' ? <><td>{record.operatorCount}</td><td>{record.vehicleCount}</td></> : showProvider && <td className="provider-cell">{record.providerName}{kind === 'vehicles' && record.connectionBasis === 'uber_reports' && <small>Linked from Uber reports</small>}</td>}{kind === 'vehicles' && uber && <td>{[...new Set((record.connections || []).map((row) => row.operatorName))].join(', ') || 'No vehicle activity reported'}</td>}
      {kind === 'vehicles' ? <><td>{[record.year, record.make, record.model].filter(Boolean).join(' ') || '—'}</td><td>{record.plate || '—'}</td></> : <SummaryCells summary={record.summary} uber={uber} />}<td><Status hasTripData={record.hasTripData} /><ContractBadge status={record.contractStatus} /></td>
    </tr>)}</tbody></table></div> : <Empty>{query ? `No ${activity} ${kind} match your search.` : !records.length ? `No ${kind} reported for this division yet.` : `No ${activity} ${kind} in this division.`}</Empty>}
    <div className="warehouse-pagination"><span>{filtered.length ? `${(currentPage - 1) * 25 + 1}–${Math.min(currentPage * 25, filtered.length)} of ${filtered.length}` : '0 records'}</span><div><button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button><span>{currentPage} / {pages}</span><button disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Next</button></div></div>
  </section>;
}

function ProfileHeading({ kind, record, children }) {
  return <div className="profile-heading"><span className="profile-avatar" aria-hidden="true">{initials(record.name)}</span><div><span className="section-kicker">{kind} PROFILE</span><h2>{record.name}</h2>{children}</div><Status hasTripData={record.hasTripData} /></div>;
}

function ProviderProfile({ state, retry, onOpenOperator, onOpenVehicle, vehicles = [], division }) {
  const uber = division.serviceType === 'uber';
  const [showVehicles, setShowVehicles] = useState(false);
  return <LoadState state={state} retry={retry}>{(data) => <>
    <section className="warehouse-panel profile-overview"><ProfileHeading kind="PROVIDER" record={data.provider}><p>{data.provider.operatorCount} operators · {data.provider.vehicleCount} vehicles in this division</p></ProfileHeading><Info items={[["Manager", data.provider.manager]]} /><Metrics summary={data.provider.summary} uber={uber} /></section>
    {data.unassignedRecords > 0 && <p className="directory-notice">{data.unassignedRecords} performance records have no assigned operator. They remain in the provider total.</p>}
    <DirectoryTable kind="operators" title="Operator performance"  records={data.operators} onOpen={onOpenOperator} showProvider={false} uber={uber} />
    <section className="provider-fleet"><button className="provider-fleet-toggle" type="button" aria-expanded={showVehicles} onClick={() => setShowVehicles(value => !value)}>Provider vehicles ({vehicles.length})<Icon name="chevron" width="15" height="15" /></button>
      {showVehicles && <DirectoryTable kind="vehicles" records={vehicles} onOpen={onOpenVehicle} uber={uber} />}
    </section>
  </>}</LoadState>;
}

const money = (cents) => cents == null ? 'Not reported' : (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

function OperatorAdjustments({ path, revision, onSessionExpired, uber = false, focusReference = null }) {
  const [retry, setRetry] = useState(0);
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(null);
  const state = useWarehouse(path, `${revision}:${retry}`, onSessionExpired);
  return <LoadState state={state} retry={() => setRetry((value) => value + 1)}>{(data) => {
    const filtered = data.rows.filter((row) => category === 'all' || row.category === category);
    const focusIndex = filtered.findIndex(row => row.reference === focusReference);
    const pages = Math.max(1, Math.ceil(filtered.length / 25)), currentPage = Math.min(page || (focusIndex >= 0 ? Math.floor(focusIndex / 25) + 1 : 1), pages);
    const reviewCount = data.review.identity + data.review.conflicts + data.review.tolls;
    return <div className="operator-adjustments">
      <div className="adjustment-intro"><div><h3>Credits, deductions & tolls</h3></div></div>
      {!data.identityLinked && <p className="directory-notice">No unambiguous Orion operator link was found for this division.{uber && ' Uber refunds are matched separately by driver UUID.'}</p>}
      {data.sourceNotices?.length > 0 && <details><summary>Transaction availability</summary>
        {data.sourceNotices.map(notice => <p key={notice}>{notice}</p>)}
      </details>}
      {reviewCount > (data.reviewRecords?.length || 0) && <p className="directory-notice">{reviewCount - (data.reviewRecords?.length || 0)} related source records need an operator, division or duplicate-record review and are excluded from these totals.</p>}
      {data.review.amounts > 0 && <p className="directory-notice">{data.review.amounts} amounts could not be read. They remain in the ledger as “Not reported” and are excluded from totals.</p>}
      {data.review.periods > 0 && <p className="directory-notice">{data.review.periods} Uber refund totals span dates outside this selection. Include their full report period to see those amounts; totals are never split or prorated.</p>}
      {data.review.uberMissingAmounts > 0 && <p className="directory-notice">{data.review.uberMissingAmounts} Uber driver reports do not supply a readable toll-refund amount. No refund or zero amount is assumed for those reports.</p>}
      {uber && <p className="directory-notice">{data.uberTollSourceAvailable ? 'Uber toll refunds are reported as driver-level credits for a complete source period. They are separate from vehicle toll expenses.' : 'No dedicated Uber toll-refund feed is available for this division. Any matched tolls or Orion entries from other sources still appear below.'}</p>}
      <div className="adjustment-totals">{data.totals.map((total) => <div key={total.category}><span>{total.label}</span><strong>{total.count} {total.count === 1 ? 'entry' : 'entries'}</strong><div className="adjustment-amounts">{total.count ? <>
        {total.creditCount > 0 && <p className="adjustment-credit">{money(total.creditCents)} <small>credit</small></p>}
        {total.deductionCount > 0 && <p className="adjustment-deduction">{money(total.deductionCents)} <small>deduction</small></p>}
        {total.expenseCount > 0 && <p>{money(total.expenseCents)} <small>expense</small></p>}
        {total.creditCount + total.deductionCount + total.expenseCount === 0 && <p>No readable total</p>}
      </> : !total.reviewCount && <p>None reported</p>}{total.reviewCount > 0 && <p>{total.reviewAmountCount > 0 && <>{money(total.reviewAmountCents)} <small>reported · </small></>}<small>{total.reviewCount} awaiting matching</small></p>}</div></div>)}</div>
      <div className="adjustment-ledger-toolbar"><h4>Adjustment ledger <span>{filtered.length}</span></h4><label>Category<select aria-label="Category" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}><option value="all">All categories</option>{data.totals.map((total) => <option key={total.category} value={total.category}>{total.label}</option>)}</select></label></div>
      {filtered.length ? <div className="warehouse-table-scroll" tabIndex="0" aria-label="Adjustment ledger table"><table className="warehouse-table adjustment-ledger"><thead><tr><th scope="col">Date</th><th scope="col">Category / detail</th><th scope="col">Amount</th><th scope="col">Recorded as</th><th scope="col">Processing status</th></tr></thead><tbody>{filtered.slice((currentPage - 1) * 25, currentPage * 25).map((row) => <tr key={row.id}>
        <th scope="row">{row.periodStart ? `${dateLabel(row.periodStart)} – ${dateLabel(row.periodEnd)}` : dateLabel(row.date)}<small className="adjustment-reference" title={row.reference}>{row.reference}</small></th>
        <td className="adjustment-description">{data.totals.find((total) => total.category === row.category)?.label}<small>{row.type}</small>{row.description && <details><summary>Details</summary><p>{row.description}</p></details>}</td>
        <td className="adjustment-money">{money(row.amountCents)}</td><td><span className={`adjustment-treatment adjustment-${row.treatment}`}>{human(row.treatment)}</span></td><td>{row.processed == null ? 'Not reported' : row.processed}</td>
      </tr>)}</tbody></table></div> : <Empty>No matched adjustments reported for this operator and period.</Empty>}
      <div className="warehouse-pagination"><span>{filtered.length} entries</span><div><button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button><span>{currentPage} / {pages}</span><button disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Next</button></div></div>
      {data.reviewRecords?.length > 0 && <section className="statement-section"><h4>Items to resolve</h4><StatementGaps initialQuery={data.reviewRecords.some(row => row.reference === focusReference) ? focusReference : ''} gaps={[{ code: 'financial_review', action: 'Check the transaction matching evidence.', records: data.reviewRecords.map(row => ({ ...row, field: row.type })) }]} /></section>}
      {data.orionRecords?.some((row) => !row.hasAmounts) && <details className="orion-performance-notes"><summary>Orion performance records without amounts ({data.orionRecords.filter((row) => !row.hasAmounts).length})</summary><p>Source records with no financial amount. They do not create a bonus or deduction.</p>{data.orionRecords.filter((row) => !row.hasAmounts).map((row) => <article key={row.id}><strong>{dateLabel(row.date)} · {row.type}</strong><p>{row.description || 'No source note supplied.'}</p><small>Processing: {row.processed || 'Not reported'}</small></article>)}</details>}
      
    </div>;
  }}</LoadState>;
}

function OperatorProfile({ state, retry, timezone, onPage, onProvider, adjustmentPath, revision, onSessionExpired, division, adjustmentReference = null }) {
  const uber = division.serviceType === 'uber';
  const [view, setView] = useState(adjustmentReference ? 'adjustments' : uber ? 'daily' : 'trips');
  const clock = (instant, fallback) => {
    if (!instant) return fallback || '—';
    try { return new Date(instant).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: timezone || 'America/New_York' }); } catch { return '—'; }
  };
  return <LoadState state={state} retry={retry}>{(data) => <>
    <section className="warehouse-panel profile-overview"><ProfileHeading kind="OPERATOR" record={data.operator}>{data.operator.activityOnly && <p>Activity in this division</p>}</ProfileHeading>
      <Info items={[["Employee ID", data.operator.employeeId], ["Mobile", data.operator.mobile], ["Eligibility", data.operator.eligibilities], ["Current provider", data.operator.providerId ? <button className="profile-link" onClick={() => onProvider(data.operator.providerId)}>{data.operator.providerName}</button> : null]]} />
      <Metrics summary={data.operator.summary} uber={uber} />
    </section>
    <section className="warehouse-panel">
      <div className="profile-view-tabs" aria-label="Operator detail views">{(uber ? [['daily', `Uber daily activity (${data.daily.length})`], ['adjustments', 'Adjustments']] : [['trips', `Trip ledger (${data.trips.total})`], ['daily', `Daily activity (${data.daily.length})`], ['events', `Operational events (${data.events.length})`], ['adjustments', 'Adjustments']]).map(([key, label]) => <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>
      {view === 'adjustments' && <OperatorAdjustments key={adjustmentPath} path={adjustmentPath} revision={revision} onSessionExpired={onSessionExpired} uber={uber} focusReference={adjustmentReference} />}
      {view === 'trips' && <>
        
        {data.trips.rows.length ? <div className="warehouse-table-scroll" tabIndex="0" aria-label="Trip ledger table"><table className="warehouse-table trip-ledger"><thead><tr><th scope="col">Date / trip</th><th scope="col">Route</th><th scope="col">Scheduled pickup</th><th scope="col">Actual pickup</th><th scope="col">Actual drop-off</th><th scope="col">Pickup OTP</th><th scope="col">Trip status</th><th scope="col">Miles</th></tr></thead><tbody>{data.trips.rows.map((trip) => <tr key={trip.id} className={data.trips.focusedReference === trip.reference ? 'trip-focused' : undefined}><th scope="row">{dateLabel(trip.date)}<small className="trip-reference">{trip.reference}</small></th><td>{trip.route}</td><td>{clock(trip.scheduledPickupAt, trip.scheduledPickupTime)}</td><td>{clock(trip.actualPickupAt, trip.actualPickupTime)}</td><td>{clock(trip.actualDropoffAt, trip.actualDropoffTime)}</td><td><span className={`timing-badge timing-${trip.timing}`}>{trip.otpIncluded === false ? 'Not included' : trip.timing === 'unavailable' ? 'Unavailable' : trip.timing === 'late' ? 'Late' : 'On time'}</span></td><td>{human(trip.status)}</td><td>{Number.isFinite(trip.miles) ? trip.miles.toLocaleString() : 'Unavailable'}</td></tr>)}</tbody></table></div> : <Empty>No trip-level records supplied for this operator and period. Check daily activity for reported totals.</Empty>}
        <div className="warehouse-pagination"><span>{data.trips.total} trip records</span><div><button disabled={data.trips.page <= 1 || state.loading} onClick={() => onPage(data.trips.page - 1)}>Previous</button><span>{data.trips.page} / {data.trips.pages}</span><button disabled={data.trips.page >= data.trips.pages || state.loading} onClick={() => onPage(data.trips.page + 1)}>Next</button></div></div>
      </>}
      
      {view === 'daily' && (data.daily.length ? <div className="warehouse-table-scroll" tabIndex="0" aria-label="Daily activity table"><table className="warehouse-table"><thead><tr><th scope="col">Service date</th>{!uber && <th scope="col">Routes / outcome</th>}<SummaryHeaders uber={uber} />{uber && <><th scope="col">On-trip hours</th><th scope="col">En-route hours</th></>}</tr></thead><tbody>{data.daily.map((row) => <tr key={row.date}><th scope="row">{dateLabel(row.date)}</th>{!uber && <td className="outcome-cell">{row.routes.join(', ') || '—'}<small>{row.outcomes.map(human).join(' · ')}</small></td>}<SummaryCells summary={row.summary} uber={uber} />{uber && <><td>{hours(row.summary.uber?.onTripHours)}</td><td>{hours(row.summary.uber?.enrouteHours)}</td></>}</tr>)}</tbody></table></div> : <Empty>No daily activity reported in this period.</Empty>)}
      {view === 'events' && (data.events.length ? <div className="warehouse-table-scroll" tabIndex="0" aria-label="Operational events table"><table className="warehouse-table"><thead><tr><th scope="col">Service date</th><th scope="col">Route</th><th scope="col">Reported event</th></tr></thead><tbody>{data.events.map((event) => <tr key={event.id}><th scope="row">{dateLabel(event.date)}</th><td>{event.route}</td><td>{event.label}</td></tr>)}</tbody></table></div> : <Empty>No operational events reported in this period.</Empty>)}
    </section>
  </>}</LoadState>;
}

function VehicleProfile({ record, onProvider, onOperator }) {
  if (!record) return <Empty>This vehicle is no longer in the division directory.</Empty>;
  return <section className="warehouse-panel profile-overview"><ProfileHeading kind="VEHICLE" record={record}><p>{[record.year, record.make, record.model].filter(Boolean).join(' ') || 'Vehicle information'}</p></ProfileHeading><Info items={[["Vehicle code", record.name], ["Plate", record.plate], ["VIN", record.vin], ["Provider", record.providerId ? <button className="profile-link" onClick={() => onProvider(record.providerId)}>{record.providerName}</button> : record.providerName]]} />
    {!!record.connections?.length && <div className="vehicle-connections"><h3>Reported operator and provider connections</h3><p>Connected automatically from Uber’s vehicle reports across this division’s available history. Dates show first and last observations, not a continuous assignment.</p><div className="warehouse-table-scroll" tabIndex="0" aria-label="Vehicle connections"><table className="warehouse-table"><thead><tr><th scope="col">Operator</th><th scope="col">Provider</th><th scope="col">First reported</th><th scope="col">Last reported</th><th scope="col">Reported days</th></tr></thead><tbody>{record.connections.map((row, index) => <tr key={index}><td>{row.operatorId ? <button className="profile-link" onClick={() => onOperator(row.operatorId)}>{row.operatorName}</button> : row.operatorName}</td><td>{row.providerId ? <button className="profile-link" onClick={() => onProvider(row.providerId)}>{row.providerName}</button> : row.providerName}{row.providerBasis === 'current_operator' && <small>Current operator’s provider; historical provider not supplied</small>}</td><td>{dateLabel(row.firstReported)}</td><td>{dateLabel(row.lastReported)}</td><td>{row.daysReported}</td></tr>)}</tbody></table></div></div>}
  </section>;
}

export default function DivisionWorkspace({ division, divisions, workspace = division, programPage, onProgramChange, statementStart, onStatementService, onBack, onSessionExpired }) {
  const can = usePermissions();
  const [section, setSection] = useState(() => {
    const permission = { assets: 'assets.view', contracting: 'contracts.view', calculation: 'engines.view' };
    if (programPage && permission[programPage.section] && can(permission[programPage.section])) return programPage.section;
    if ((statementStart || workspace.programs) && can('statements.view')) return 'statements';
    return Object.keys(permission).find(key => can(permission[key])) ||
      (can('statements.view') ? 'statements' : division.code === 'DIV_13' && can('invoices.view') ? 'invoicing' : 'none');
  });
  const [expandedSections, setExpandedSections] = useState({ contracting: section === 'contracting', assets: section === 'assets', calculation: section === 'calculation' });
  const [contractingView, setContractingView] = useState(programPage?.contractingView || 'onboarding');
  const [contractingOwnerKey, setContractingOwnerKey] = useState('');
  const [engineSelection, setEngineSelection] = useState(null);
  const [engineView, setEngineView] = useState(programPage?.engineView || 'schedules');
  const [navigationOpen, setNavigationOpen] = useState(false);
  const navigationToggle = useRef(null);
  const [providerActivity, setProviderActivity] = useState('active');
  const [selected, setSelected] = useState(null);
  const [period, setPeriod] = useState(null);
  const [draft, setDraft] = useState(null);
  const [rangeError, setRangeError] = useState('');
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(1);
  const refresh = () => setRevision((value) => value + 1);
  const base = `/staff/divisions/${encodeURIComponent(division.id)}`;
  const directory = useWarehouse(can('assets.view') ? `${base}/directory?${periodQuery(period)}` : null, revision, onSessionExpired, section === 'assets');
  const effectivePeriod = period || directory.data?.period;
  const firstDate = directory.data?.historyStartDate;
  const asOf = directory.data?.asOf;
  const displayedPeriod = draft || effectivePeriod || { from: '', to: '' };
  const detailPath = section === 'assets' && selected && selected.kind !== 'vehicles' && effectivePeriod ? `${base}/${selected.kind}/${encodeURIComponent(selected.id)}?${periodQuery(effectivePeriod)}&page=${page}${selected.tripId ? `&trip=${encodeURIComponent(selected.tripId)}` : ''}` : null;
  const detail = useWarehouse(detailPath, revision, onSessionExpired);
  const refreshState = useRef({}); refreshState.current = { loading: directory.loading || (!!detailPath && detail.loading), section };

  useEffect(() => {
    const update = () => { if (document.visibilityState !== 'hidden' && refreshState.current.section === 'assets' && !refreshState.current.loading) setRevision((value) => value + 1); };
    const timer = setInterval(update, 60000);
    window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);

  function open(kind, id, returnProvider = null) { setSelected({ kind, id, returnProvider }); setPage(1); }
  function resolveStatement({ destination, payee, cycle, record }) {
    if (destination === 'contracting' && can('contracts.view')) { setContractingOwnerKey(`${payee.type}:${payee.id}`); setContractingView('contracts'); setSection('contracting'); setExpandedSections(value => ({ ...value, contracting: true })); }
    if (destination === 'calculation' && can('engines.view')) { setSection('calculation'); setExpandedSections(value => ({ ...value, calculation: true })); }
    if (destination === 'assets' && can('assets.view')) { setPeriod({ from: record?.date || cycle.startDate, to: record?.through || record?.date || cycle.endDate }); setDraft(null); open(record?.operatorId || payee.type === 'operator' ? 'operators' : 'providers', record?.operatorId || payee.id, record?.operatorId && payee.type === 'provider' ? payee.id : null); if (record?.tripId || record?.reference) setSelected(value => ({ ...value, tripId: record.tripId, adjustmentReference: record.reference })); setSection('assets'); setExpandedSections(value => ({ ...value, assets: true })); }
  }
  function toggleSection(key) {
    setExpandedSections((previous) => ({ ...previous, [key]: section !== key || !previous[key] }));
    setSection(key);
  }
  function closeNavigation() {
    if (navigationOpen) { setNavigationOpen(false); navigationToggle.current?.focus(); }
  }
  function applyPeriod(event) {
    event.preventDefault();
    if (!firstDate || !asOf) return;
    if (!displayedPeriod.from || !displayedPeriod.to || displayedPeriod.from > displayedPeriod.to || displayedPeriod.from < firstDate || displayedPeriod.to > asOf) { setRangeError(`Choose dates from ${dateLabel(firstDate)} through ${dateLabel(asOf)}.`); return; }
    setRangeError(''); setPeriod({ ...displayedPeriod }); setPage(1);
  }
  if (section === 'none') return <div><button onClick={onBack}>All divisions</button><p>No workspace permissions are assigned to this account.</p></div>;
  return <div className="division-workspace">
    <aside className="division-sidebar" aria-label="Workspace navigation" onKeyDown={(event) => { if (event.key === 'Escape' && navigationOpen) { event.preventDefault(); closeNavigation(); } }}>
      <button className="workspace-nav-toggle" ref={navigationToggle} aria-label={section === 'invoicing' ? 'Invoicing navigation' : section === 'contracting' ? 'Contracting navigation' : section === 'assets' ? 'Assets navigation' : section === 'statements' ? 'Statements navigation' : 'Calculation Engine navigation'} aria-expanded={navigationOpen} aria-controls="workspace-navigation-body" onClick={() => setNavigationOpen(!navigationOpen)}><Icon name={navigationOpen ? 'close' : 'menu'} width="18" height="18" /><span>{section === 'invoicing' ? 'Invoicing' : section === 'contracting' ? 'Contracting' : section === 'assets' ? 'Assets' : section === 'statements' ? 'Statements' : 'Calculation Engine'} {!['statements','invoicing'].includes(section) && <span className="workspace-mobile-section">/ {section === 'contracting' ? contractingView === 'onboarding' ? 'Onboarding' : contractingView === 'contracts' ? 'Profile setup' : 'Reference templates' : section === 'assets' ? 'Providers' : engineView === 'schedules' ? 'Schedule A' : 'Service Agreement'}</span>}</span></button>
      <div id="workspace-navigation-body" className={'division-sidebar-body' + (navigationOpen ? ' is-open' : '')}>
        <button className="back-to-divisions" onClick={onBack}><Icon name="divisions" width="17" height="17" />All divisions</button>
        <span className="workspace-nav-label">WORKSPACE</span>
        <nav className="workspace-navigation" aria-label="Division sections">
          <button hidden={!can('contracts.view')} className="workspace-section-toggle" aria-pressed={section === 'contracting'} aria-expanded={expandedSections.contracting} aria-controls="contracting-navigation" onClick={() => toggleSection('contracting')}><Icon name="document" width="18" height="18" /><span>Contracting</span><Icon name="chevron" className="workspace-chevron" width="15" height="15" /></button>
          <nav id="contracting-navigation" className="asset-type-navigation" aria-label="Contracting sections" hidden={!can('contracts.view') || !expandedSections.contracting}>{[['onboarding','Onboarding','staff'],['contracts','Profile setup','staff'],['templates','Reference templates','document']].map(([key,label,icon])=><button key={key} aria-pressed={section==='contracting'&&contractingView===key} onClick={()=>{setSection('contracting');setContractingView(key);closeNavigation();}}><Icon name={icon} width="17" height="17" /><span className="asset-type-label">{label}</span></button>)}</nav>
          <button hidden={!can('assets.view')} className="workspace-section-toggle" aria-pressed={section === 'assets'} aria-expanded={expandedSections.assets} aria-controls="asset-navigation" onClick={() => toggleSection('assets')}><Icon name="home" width="18" height="18" /><span>Assets</span><Icon name="chevron" className="workspace-chevron" width="15" height="15" /></button>
          <nav id="asset-navigation" className="asset-type-navigation" aria-label="Asset types" hidden={!can('assets.view') || !expandedSections.assets}><button aria-pressed={section === 'assets'} onClick={() => { setSection('assets'); setSelected(null); setPage(1); closeNavigation(); }}><Icon name="provider" width="17" height="17" /><span className="asset-type-label">Providers</span>{directory.data?.providers && <span className="asset-type-count">{directory.data.providers.length}</span>}</button></nav>
          <button hidden={!can('engines.view')} className="workspace-section-toggle" aria-pressed={section === 'calculation'} aria-expanded={expandedSections.calculation} aria-controls="calculation-navigation" onClick={() => toggleSection('calculation')}><Icon name="calculator" width="18" height="18" /><span>Calculation Engine</span><Icon name="chevron" className="workspace-chevron" width="15" height="15" /></button>
          <nav id="calculation-navigation" className="asset-type-navigation" aria-label="Calculation Engine sections" hidden={!can('engines.view') || !expandedSections.calculation}>{[['schedules', 'Schedule A', 'document'], ['agreements', 'Service Agreement', 'link']].map(([key, label, icon]) => <button key={key} aria-pressed={section === 'calculation' && engineView === key} onClick={() => { setSection('calculation'); setEngineView(key); closeNavigation(); }}><Icon name={icon} width="17" height="17" /><span className="asset-type-label">{label}</span></button>)}</nav>
          <button hidden={!can('statements.view')} className="workspace-section-toggle" aria-pressed={section === 'statements'} onClick={() => { setSection('statements'); closeNavigation(); }}><Icon name="document" width="18" height="18" /><span>Statements</span></button>
          {division.code === 'DIV_13' && can('invoices.view') && <button className="workspace-section-toggle" aria-pressed={section === 'invoicing'} onClick={() => { setSection('invoicing'); closeNavigation(); }}><Icon name="document" width="18" height="18" /><span>Invoicing</span></button>}
        </nav>
      </div>
    </aside>
    <div className="workspace-content">
      <div className="division-detail-heading"><div><div className="section-kicker">{workspace.code.replaceAll('_', ' ')} / DIVISION WORKSPACE</div><h1>{workspace.name}</h1></div>
        {workspace.programs && section !== 'statements' ? <div className="dart-programs" role="group" aria-label="Division 3 service">
          {workspace.programs.map(program => <button key={program.id} aria-pressed={program.id === division.id}
            onClick={() => program.id !== division.id && onProgramChange(program.id, { section, contractingView, engineView })}>
            {dartServices[program.code]}
          </button>)}
        </div> : <span className="service-badge">{human(division.serviceType)}</span>}
      </div>
      <ScreenBoundary key={section}>
      {section === 'invoicing' ? <Invoicing division={division} onSessionExpired={onSessionExpired} /> : section === 'contracting' ? <Contracting division={division} initialOwnerKey={contractingOwnerKey} view={contractingView} onViewChange={setContractingView} onSessionExpired={onSessionExpired} onProfile={(payee)=>{if (!can('assets.view')) return; setSection('assets');setExpandedSections((value)=>({...value,assets:true}));open(payee.type==='operator'?'operators':'providers',payee.id);refresh();}} onEngine={(view,id)=>{if (!can('engines.view')) return; setEngineView(view);setEngineSelection(id);setSection('calculation');setExpandedSections((value)=>({...value,calculation:true}));}} /> : section === 'statements' ? <StatementQueue division={division} divisions={divisions} initialSelection={statementStart} onStatementService={onStatementService} onSessionExpired={onSessionExpired} onResolve={resolveStatement} /> : section === 'calculation' ? <CalculationEngine key={engineSelection || 'default'} initialDocumentId={engineSelection} division={division} view={engineView} onViewChange={setEngineView} onSessionExpired={onSessionExpired} onContracting={() => { if (!can('contracts.view')) return; setContractingOwnerKey(''); setSection('contracting'); setContractingView('contracts'); setExpandedSections((value) => ({ ...value, contracting: true })); }} /> : <>
      <form className="performance-period" onSubmit={applyPeriod}><div className="period-title"><Icon name="calendar" width="19" height="19" /><div><strong>Reporting period</strong><span>{period ? 'Custom dates' : firstDate ? `Since ${dateLabel(firstDate)}` : 'Full history'}</span></div></div><label>From<input type="date" required min={firstDate} max={asOf} value={displayedPeriod.from} onChange={(event) => setDraft({ ...displayedPeriod, from: event.target.value })} /></label><label>Through<input type="date" required min={firstDate} max={asOf} value={displayedPeriod.to} onChange={(event) => setDraft({ ...displayedPeriod, to: event.target.value })} /></label><button className="period-apply" type="submit" disabled={!firstDate || !asOf}>Apply</button><button type="button" className="warehouse-text-button" onClick={() => { setPeriod(null); setDraft(null); setPage(1); setRangeError(''); refresh(); }}>Full history</button><button type="button" className="refresh-divisions" disabled={directory.loading} aria-label="Refresh warehouse data" onClick={refresh}><Icon name="refresh" width="16" height="16" />Refresh</button></form>
      {rangeError && <p className="form-error" role="alert">{rangeError}</p>}
      {selected && <button className="profile-back" onClick={() => selected.returnProvider ? open('providers', selected.returnProvider) : setSelected(null)}>← {selected.returnProvider ? 'Back to provider' : 'All providers'}</button>}
      {selected?.kind === 'providers' ? <ProviderProfile key={selected.id} state={detail} retry={refresh} onOpenOperator={(id) => open('operators', id, selected.id)} onOpenVehicle={(id) => open('vehicles', id, selected.id)} vehicles={(directory.data?.vehicles || []).filter(vehicle => vehicle.providerId === selected.id || vehicle.providerIds?.includes(selected.id))} division={division} />
        : selected?.kind === 'operators' ? <OperatorProfile key={selected.id} adjustmentReference={selected.adjustmentReference} state={detail} retry={refresh} timezone={division.timezone} onPage={value => { setPage(value); setSelected(previous => ({ ...previous, tripId: null })); }} onProvider={(id) => open('providers', id)} adjustmentPath={`${base}/operators/${encodeURIComponent(selected.id)}/adjustments?${periodQuery(effectivePeriod)}`} revision={revision} onSessionExpired={onSessionExpired} division={division} />
          : <LoadState state={directory} retry={refresh}>{(data) => selected?.kind === 'vehicles' ? <VehicleProfile record={data.vehicles.find((record) => record.id === selected.id)} onProvider={(id) => open('providers', id)} onOperator={(id) => open('operators', id, selected.returnProvider)} /> : <>
            {data.unassignedRecords > 0 && <p className="directory-notice">{data.unassignedRecords} performance records are awaiting operator assignment in the warehouse.</p>}
            <DirectoryTable kind="providers" records={data.providers || []} activity={providerActivity} onActivityChange={setProviderActivity} onOpen={(id) => open('providers', id)} uber={division.serviceType === 'uber'} />
          </>}</LoadState>}
      <p className="warehouse-freshness">Saved performance · {directory.data?.refreshedAt ? `Calculated ${new Date(directory.data.refreshedAt).toLocaleString('en-US', { timeZone: 'America/New_York' })} Eastern` : 'Waiting for data'} · Reconciles at 6 p.m. and midnight Eastern{directory.loading && directory.data ? ' · Loading…' : ''}</p>
      </>}
      </ScreenBoundary>
    </div>
  </div>;
}
