import { useState } from 'react';
import { Breakdown, ReportPages, ReportStatus, ReportTable, ReportTabs, TrendChart, clock, day, money, quantity, percent as ratio, useProviderReport } from './ProviderReports';
import './DivisionWorkspace.css';

const number = value => Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 2 }) : 'Not reported';
const percent = value => Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : 'Not reported';
const metrics = (summary = {}, uber) => uber ? [
  ['Completed trips', summary.completedTrips], ['Online hours', summary.uber?.totalSupplyHours], ['On-trip hours', summary.uber?.onTripHours],
  ['En-route hours', summary.uber?.enrouteHours], ['Acceptance', summary.uber?.acceptanceRate, true],
  ['Driver cancellation', summary.uber?.cancellationRate, true], ['Utilization', summary.uber?.vehicleUtilization, true],
] : [['Completed trips', summary.completedTrips], ['System utilization hours', summary.revenueHours], ['On-time performance', summary.otpPct, true],
  ['Late to first', summary.lateToFirst], ['Late deploy', summary.lateDeploy], ['Route closures', summary.closures]];

function PendingOperators({ operators }) {
  if (!operators.length) return <p className="provider-empty">No pending operators.</p>;
  return <>
    <p className="provider-operator-note">These operators have no recorded trips or service with your company yet.</p>
    <div className="provider-operator-table provider-pending-table">
      <table className="warehouse-table" aria-label="Pending operators">
        <thead><tr><th scope="col">Operator</th><th scope="col">Warehouse status</th></tr></thead>
        <tbody>{operators.map(row => <tr key={row.id}>
          <th scope="row">{row.name}</th>
          <td>{row.warehouseStatus && row.warehouseStatus !== 'CONFLICT'
            ? <span className="provider-warehouse-status">{row.warehouseStatus}</span>
            : row.warehouseStatus === 'CONFLICT' ? 'Conflicting statuses' : 'Status unavailable'}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </>;
}

function OperatorPerformance({ operators, uber, selected, onSelect }) {
  const active = operators.filter(row => !row.pending);
  const pending = operators.filter(row => row.pending);
  const showPending = selected === 'pending' || (!selected && !active.length && pending.length > 0);
  const columns = metrics({}, uber);
  return <>
    <div className="provider-table-heading">
      <h3>Operator performance</h3>
      <div className="asset-activity-tabs provider-operator-tabs" role="group" aria-label="Operator activity">
        <button type="button" aria-pressed={!showPending} onClick={() => onSelect('active')}>Active <span>{active.length}</span></button>
        <button type="button" aria-pressed={showPending} onClick={() => onSelect('pending')}>Pending <span>{pending.length}</span></button>
      </div>
    </div>
    {showPending ? <PendingOperators operators={pending} /> :
      <div className="warehouse-table-scroll provider-operator-table" role="region" aria-label="Operator performance details" tabIndex="0">
        <table className="warehouse-table">
          <thead><tr><th scope="col">Operator</th>{columns.map(([label]) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{active.map(row => <tr key={row.id}>
            <th scope="row">{row.name}</th>
            {row.summary?.daysReported === 0 && !row.summary.lateToFirst && !row.summary.lateDeploy && !row.summary.closures
              ? <td colSpan={columns.length}>No activity in this period</td>
              : metrics(row.summary, uber).map(([label, value, ratio]) =>
                <td key={label}>{!Number.isFinite(value) ? 'Not reported' : ratio ? percent(value) : number(value)}</td>)}
          </tr>)}
          {!active.length && <tr><td colSpan={columns.length + 1}>No active operators.</td></tr>}</tbody>
        </table>
      </div>}
  </>;
}

function TripRows({ report, operator, onSessionExpired }) {
  const [page, setPage] = useState(1);
  const result = useProviderReport('/provider/performance/trips', { profile: report.profile, ...report.period, operator, page }, onSessionExpired);
  const { data } = result;
  const time = (value, fallback) => clock(value, report.division.timezone, fallback);
  return <>
    <ReportStatus {...result} label="trip details" />
    {data && (data.trips.length ? <>
      <ReportTable title="Operator trip records" rows={data.trips}
        headers={['Service date', 'Trip', 'Route', 'Requested', 'Scheduled', 'Pickup', 'Drop-off', 'Miles', 'Status']}
        cells={row => [day(row.date), row.reference, row.route, time(row.requestedAt), time(row.scheduledAt, row.scheduledTime),
          time(row.pickupAt, row.pickupTime), time(row.dropoffAt, row.dropoffTime), quantity(row.miles), row.status]} />
      <ReportPages {...data} onChange={setPage} />
    </> : <p className="provider-empty">No individual trip records available for these dates.</p>)}
  </>;
}

function PerformanceTrips({ report, onSessionExpired }) {
  const operators = report.operators.filter(row => !row.pending);
  const [selected, setSelected] = useState('');
  const operator = operators.find(row => row.id === selected) || operators.find(row => row.summary?.completedTrips > 0) || operators[0];
  if (!operator) return <p className="provider-empty">No active operators.</p>;
  return <>
    <div className="report-controls"><label>Operator<select value={operator.id} onChange={event => setSelected(event.target.value)}>
      {operators.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}
    </select></label>{report.division.timezone && <span>Local times · {report.division.timezone}</span>}</div>
    <TripRows key={operator.id} report={report} operator={operator.id} onSessionExpired={onSessionExpired} />
  </>;
}

const closureDate = date => new Date(date+'T12:00:00Z').toLocaleDateString('en-US',
  { month:'short', day:'numeric', year:'numeric', timeZone:'UTC' });
const amount = cents => Number.isSafeInteger(cents) ? money(cents) : '—';

const tierName = tier => tier ? tier+'% tier' : 'Core rate';

function ClosureWeek({ week }) {
  return <section className="closure-week">
    <div className="closure-heading">
      <strong>Week of {closureDate(week.from)}</strong>
      {Number.isFinite(week.target) && <small>{week.holidayDates?.length ? 'Holiday-adjusted target' : 'Weekly target'} · {number(week.target)} h</small>}
    </div>
    <ul className="closure-rows">
      {week.rows.map((row,i)=><li key={i}>
        <div><strong>Route {row.route}</strong><span>{closureDate(row.date)}</span><small>{row.label}</small></div>
        <div className="closure-comparison">
          {Number.isFinite(row.averageTrips) && <>
            <div><span>Completed <b>{number(row.completedTrips)}</b></span><span>Day average <b>{number(row.averageTrips)}</b></span></div>
            <small>{number(row.extraTrips)} extra trips · {row.sampleRoutes} open {row.sampleRoutes===1?'route':'routes'} sampled</small>
            {row.extraTrips > 0 && row.mileageRoutes > 0 && row.mileageRoutes < row.sampleRoutes &&
              <small>Verified mileage from {row.mileageRoutes} of {row.sampleRoutes} routes</small>}
          </>}
          {Number.isFinite(row.projected) && <>
            <div><b>TUI {percent(week.attainment)} → {percent(row.projected)}</b><span>+{number(row.additionalHours)} h</span></div>
            {row.outsideIncentive && <small>Outside Schedule A incentive hours</small>}
            <div className="closure-track" aria-hidden="true">
              <span style={{width:100*week.attainment+'%'}} />
              <span style={{width:100*Math.max(0,row.projected-week.attainment)+'%'}} />
            </div>
          </>}
        </div>
        <div className="closure-extra">{row.reason ? <small>{row.reason}</small> :
          <><strong>{amount(row.additionalCents)}</strong><small>Extra trips at projected rate</small>
            <small>{tierName(row.tier)} → {tierName(row.projectedTier)}</small></>}</div>
      </li>)}
    </ul>
    {Number.isFinite(week.projected) && <div className="closure-impact">
      <span>Combined TUI <b>{percent(week.attainment)} → {percent(week.projected)}</b></span>
      <span>Tier increase on completed trips <b>{amount(week.tierGainCents)}</b></span>
      <span>Week’s potential gain <b>{amount(week.additionalCents)}</b></span>
    </div>}
    {week.projected != null && week.additionalCents == null && <p>Incomplete trip or rate data excludes this week from the total.</p>}
  </section>;
}

function ClosureEarnings({ report, onSessionExpired }) {
  const result = useProviderReport('/provider/performance/closures',
    { profile:report.profile, ...report.period },onSessionExpired);
  const { data } = result;
  const weeks = data?.weeks || [], rows = weeks.flatMap(week => week.rows);
  return <section className="report-standards closure-report" aria-label="Closed route earnings">
    <div className="closure-heading"><h3>What could your closed routes have earned?</h3><span>Schedule A estimate</span></div>
    {(!data || result.error) && <ReportStatus {...result} label="route estimates" />}
    {data && !rows.length && <p>No route closures reported for these dates.</p>}
    {!!rows.length && <>
      {data.priced > 0 && <div className="closure-summary">
        <div><strong>{amount(data.averageAdditionalCents)}</strong><span>Average additional earnings per closed route</span></div>
        <div><strong>{amount(data.additionalCents)}</strong><span>Estimated additional earnings in total</span></div>
        <div><strong>{data.priced} of {rows.length}</strong><span>Closed route days estimated</span></div>
      </div>}
      <p>We compare your completed trips with the average on open routes in your division that day.
        Each route shows how working its remaining hours could have changed your weekly TUI.</p>
      <div className="closure-legend"><span>Actual weekly TUI</span><span>Potential increase from this route</span></div>
      <div className="closure-weeks">{weeks.map(week => <ClosureWeek week={week} key={week.from} />)}</div>
      <details><summary>How estimates work</summary>
        <p>We subtract your completed trips from the same-day average and use verified mileage from open routes to price the difference under your Schedule A.
          Each route counts once per date. We exclude standby and extra duties from the comparison.</p>
        <p>Only time within both the assigned Schedule A incentive window and the scheduled duty can raise TUI. We exclude reported breaks and use the full week’s target. Overlapping hours count once per operator.
          The combined TUI sets the projected rate for extra trips. Any higher rate on completed trips counts once for the week.</p>
        <p>Totals include only complete estimates. They exclude adjustments and do not change your VDP.</p>
      </details>
    </>}
  </section>;
}

function RouteExceptions({ exceptions }) {
  if (exceptions === null) return <p>Compass route exceptions could not be verified.</p>;
  if (!exceptions?.length) return null;
  return <section className="route-exceptions">
    <h4>Exceptions for your routes</h4>
    <p>Compass applies these scheduling rules on the listed service dates.</p>
    {exceptions.map((rule,index) => <details key={index}>
      <summary>Route {rule.route} · {rule.field === 'revenueRatio' ? 'Revenue ratio '+percent(rule.value)
        : rule.paidMinutes ? rule.paidMinutes+' min paid break' : rule.value+' min break deduction'}
        {' · '}{rule.dates.length} {rule.dates.length === 1 ? 'day' : 'days'}</summary>
      <p>Effective {closureDate(rule.effectiveFrom)}. Applies on {rule.dates.map(closureDate).join(', ')}.</p>
    </details>)}
  </section>;
}

function PerformanceAnalytics({ data, onSessionExpired }) {
  const summary = data.provider.summary, standards = data.standards || {};
  const minutes = value => Number.isInteger(value) ? value + ' min' : 'Not reported';
  const operators = data.operators.filter(row => !row.pending && Number.isFinite(row.summary?.completedTrips))
    .map(row => ({ label: row.name, value: row.summary.completedTrips })).sort((a, b) => b.value - a.value);
  return <>
    <div className="report-analytics">
      <TrendChart title="Daily performance" rows={data.daily || []} choices={[
        ['completedTrips', 'Completed trips', quantity], ['otpPct', 'On-time performance', ratio],
        ['revenueHours', 'System utilization hours', quantity], ['lateToFirst', 'Late to first', quantity],
        ['lateDeploy', 'Late deploy', quantity], ['closures', 'Route closures', quantity],
      ]} />
      <Breakdown title="Completed trips by operator" rows={operators} format={quantity} />
    </div>
    {data.division.code === 'DIV_13' && (summary.closures > 0
      ? <ClosureEarnings report={data} onSessionExpired={onSessionExpired} />
      : summary.closures === 0 && <section className="report-standards"><h3>Closed route earnings</h3><p>No route closures reported for these dates.</p></section>)}
    <section className="report-standards"><h3>Compass standards · {data.division.name}</h3>
      <dl>{[['Pickup window', minutes(standards.pickupWindowMinutes)], ['Late to first grace', minutes(standards.lateToFirstGraceMinutes)],
        ['Late deploy grace', minutes(standards.lateDeployGraceMinutes)],
        ['On-time / eligible pickups', summary.otpEligible > 0 ? (summary.otpEstimated ? 'Estimated · ' : '') + quantity(summary.otpOnTime) + ' / ' + quantity(summary.otpEligible) : 'Not reported'],
      ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <p>Compass supplies on-time performance. Pivit uses requested pickup time plus the division window.
        {standards.sparePickupOtpPopulation && ' Spare uses the published window end for ' + (standards.sparePickupOtpPopulation === 'arrive_by_pickups' ? 'arrive-by pickups.' : 'all pickups.')}</p>
      <RouteExceptions exceptions={standards.exceptions} />
    </section>
  </>;
}

export default function ProviderPerformance({ onSessionExpired, profile, onProfile }) {
  const [query, setQuery] = useState(profile ? { profile } : {}), [editedDates, setDates] = useState(null);
  const [activity, setActivity] = useState(null);
  const select = key => { setDates(null); setActivity(null); onProfile?.(key); setQuery(key ? { profile: key } : {}); };
  const [tab, setTab] = useState('operators');
  const result = useProviderReport('/provider/performance', query, onSessionExpired);
  const { data } = result, dates = editedDates || data?.period;
  const uber = data?.division.serviceType === 'uber';
  return <section className="provider-performance" aria-label="Your performance"><div className="provider-section-heading"><h2>Performance</h2><p>Available throughout the cycle, before your VDP is released.</p></div>
    <ReportStatus {...result} label="performance" reset={Object.keys(query).length ? () => select(null) : null} />
    {data && <><form className="vdp-toolbar provider-performance-filters" onSubmit={event => { event.preventDefault(); setQuery({ profile: data.profile, ...dates }); }}>
      {data.profiles.length > 1 && <label>Profile<select value={data.profile} onChange={event => select(event.target.value)}>{data.profiles.map(row => <option key={row.key} value={row.key}>{row.name} · {row.divisionName}</option>)}</select></label>}
      <label>From<input type="date" required min={data.range?.from} max={dates.to || data.range?.to} value={dates.from} onChange={event => setDates({ ...dates, from: event.target.value })} /></label>
      <label>Through<input type="date" required min={dates.from || data.range?.from} max={data.range?.to} value={dates.to} onChange={event => setDates({ ...dates, to: event.target.value })} /></label><button className="provider-primary">Show performance</button>
    </form><h3 className="provider-report-context">{data.provider.name} · {data.division.name}</h3>
    <div className="provider-metrics">{metrics(data.provider.summary, uber).map(([label, value, ratio]) => <div key={label}><span>{label}</span><strong>{ratio ? percent(value) : number(value)}</strong></div>)}</div>
    {(uber ? Object.values(data.provider.summary?.uber?.missingInputs || {}).some(value => value > 0) : data.provider.summary?.otpMissingRecords > 0 || data.provider.summary?.otpEstimated) && <p className="provider-coverage">Partial metric coverage</p>}
    {!uber && <ReportTabs label="Performance reports" choices={[['operators', 'Operators'], ['trips', 'Trip details'], ['analytics', 'Charts & analytics']]} value={tab} onChange={setTab} />}
    {uber || tab === 'operators' ? <OperatorPerformance operators={data.operators} uber={uber} selected={activity} onSelect={setActivity} />
      : tab === 'trips' ? <PerformanceTrips report={data} onSessionExpired={onSessionExpired} /> : <PerformanceAnalytics data={data} onSessionExpired={onSessionExpired} />}</>}
  </section>;
}
