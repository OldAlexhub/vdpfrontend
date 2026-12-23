import { useState } from 'react';
import { Breakdown, ReportPages, ReportStatus, ReportTable, ReportTabs, TrendChart, clock, day, money, percent, quantity, useProviderReport } from './ProviderReports';

const service = row => row.kind === 'trip' || row.kind === 'summary';
const cycleLabel = row => day(row.startDate) + ' – ' + day(row.endDate) + ', ' + row.endDate.slice(0, 4);
const status = row => row.finalized ? 'Finalized' : 'Not Finalized';
const pageSize = 30;

function duration(minutes) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return [hours && hours + ' hr', rest && rest + ' min'].filter(Boolean).join(' ');
}

function WeeklyTui({ week, asOf }) {
  const { milestones = [], hours, target, attainment, holiday } = week;
  const excluded = holiday && target === 0;
  const dates = day(week.from) + ' – ' + day(week.to);
  const closed = week.to < asOf;
  const next = milestones.find(item => item.reached === false);
  const top = milestones.at(-1)?.reached;
  const provisional = !Number.isFinite(attainment) && Number.isFinite(week.recordedAttainment);
  const ratio = provisional ? week.recordedAttainment : attainment;
  const known = Number.isFinite(ratio);
  // Avoid displaying 90.0% just below a 90% threshold.
  const roundedUp = next && Number((ratio * 100).toFixed(1)) >= next.minPercent;
  const progress = roundedUp ? '<' + next.minPercent + '%' : percent(ratio);
  return <section className="report-week" aria-label={'TUI for ' + dates}>
    <div className="tui-week-heading">
      <h4>{dates}</h4>
      <span className={top ? 'tui-top' : ''}>{top ? 'Top tier reached' : week.clockCoverage ? 'Awaiting duty times' : week.tier}</span>
    </div>
    {week.targetSource === 'compass_master' && <small>Compass Monday assignment hours</small>}
    {week.targetSource === 'contract_amendment' && <small>Dated hours amendment</small>}
    {week.targetSource === 'statement_hours_correction' && <small>Draft hours correction</small>}
    {holiday && <div className="tui-holiday">
      <strong>Holiday calculation · {holiday.dates.map(day).join(', ')}</strong>
      <span>{excluded ? 'All scheduled hours excluded. No TUI tier applies.'
        : !Number.isFinite(target) ? 'Adjusted target pending'
        : holiday.excludedHours === 0 ? 'No scheduled hours excluded. Target unchanged.'
        : quantity(holiday.originalHours) + ' hr − ' + quantity(holiday.excludedHours) + ' hr excluded = ' + quantity(target) + ' hr target'}</span>
    </div>}
    <div className="tui-week-total">
      {!excluded && known && <strong>{progress}</strong>}
      <span>{Number.isFinite(hours) ? <>{quantity(hours)}{target > 0 && ' of ' + quantity(target)} qualifying hours</>
        : target > 0 ? quantity(target) + ' qualifying hours required' : 'Weekly target unavailable'}
        {provisional && ' · Partial hours only'}</span>
    </div>
    {(week.additionalHours > 0 || week.additionalIncomplete) && <small>
      Additional service excluded from TUI · {quantity(week.additionalHours)} hr{week.additionalIncomplete && ' (partial)'}
    </small>}
    {week.standbyReview && <small>Standby compensation under review</small>}
    {known && <div className="tui-track" role="progressbar" aria-label={'Weekly TUI for ' + dates}
      aria-valuenow={Math.min(100, ratio * 100)} aria-valuetext={progress + (provisional ? ' from partial hours' : '')}>
      <span style={{ width: Math.min(100, ratio * 100) + '%' }} />
      {milestones.map(item => <i key={item.minPercent} className={item.reached ? 'reached' : ''}
        style={{ left: item.minPercent + '%' }} />)}
    </div>}
    {milestones.length > 0 && <ol className="tui-milestones" aria-label="TUI tier milestones">
      {milestones.map(item => {
        const upcoming = item === next && !closed;
        return <li key={item.minPercent} className={item.reached ? 'reached' : upcoming ? 'upcoming' : ''}>
          <strong>{item.minPercent}% tier</strong>
          <span>{Number.isFinite(item.requiredHours) ? quantity(item.requiredHours) + ' hr' : 'Target pending'}</span>
          <b>{item.reached ? '✓ Reached' : item.reached == null ? (week.clockCoverage ? 'Awaiting times' : 'Unconfirmed')
            : (upcoming ? 'Next · ' : '') + duration(item.remainingMinutes) + (closed ? ' short' : ' to go')}</b>
        </li>;
      })}
    </ol>}
  </section>;
}

function LynxCoverage({ data }) {
  const missingRate = data.rows.some(row => service(row) && row.rateCents == null);
  const notices = [
    missingRate && 'Some trips are awaiting a verified Schedule A rate.',
    data.standbyPending && 'Standby availability is under review. Covered trips are excluded from estimated income until confirmed.',
    data.ticketsPending && 'Returned tickets and collected cash are awaiting reconciliation.',
    data.fuelPending && 'Fuel reimbursement is pending verification.',
    data.unavailable && 'Adjustments are temporarily unavailable.',
    !data.unavailable && !data.ticketsPending && !data.fuelPending && data.adjustmentsCents === null && 'Some adjustments or leases are pending.',
  ].filter(Boolean);
  if (!notices.length && data.partial) notices.push('Accounting is still verifying this cycle. Estimates include known amounts only.');
  return notices.length ? <div className="provider-coverage">{notices.map(text => <div key={text}>{text}</div>)}</div> : null;
}

function Coverage({ data }) {
  if (data.division.code === 'DIV_6') return <LynxCoverage data={data} />;
  if (data.serviceSummary) {
    const pending = data.rows.some(row => service(row) && row.amountCents == null);
    return pending || data.partial || data.unavailable ? <div className="provider-coverage">
      {pending && <div>Some reported service is awaiting dated Schedule A terms or pricing details.</div>}
      {data.partial && <div>Estimated income includes verified amounts only.</div>}
      {data.unavailable && <div>Adjustments are temporarily unavailable.</div>}
    </div> : null;
  }
  const gaps = data.weekly.filter(week => week.clockCoverage);
  const missing = gaps.reduce((count, week) => count + week.clockCoverage.missing, 0);
  const dates = gaps.flatMap(week => week.clockCoverage.dates).map(day).join(', ');
  const trips = data.rows.filter(service);
  const missingRates = trips.some(row => row.coreCents === null) || (data.completedTrips > 0 && !trips.length);
  const missingMiles = trips.some(row => row.kind === 'trip' && row.miles == null);
  const missingAdjustment = !data.unavailable && data.adjustmentsCents === null;
  if (!missing && !missingRates && !missingMiles && !missingAdjustment && !data.partial && !data.unavailable) return null;
  return <div className="provider-coverage">
    {missing > 0 && <div>Compass has not published complete pullout and pull-in times for {missing} {missing === 1 ? 'duty' : 'duties'} ({dates}).
      {' '}Estimates include reported base fares. TUI updates when the times arrive.</div>}
    {missingRates && <div>Some completed trips still need a verified fare.</div>}
    {missingMiles && <div>Some trips have no reported mileage. Their estimates include only the known base fare.</div>}
    {data.unavailable && <div>Adjustment data is unavailable. Trip earnings are shown separately.</div>}
    {missingAdjustment && <div>Some adjustment or lease amounts are unconfirmed. Trip earnings are shown separately.</div>}
    {!missing && !missingRates && !missingMiles && !data.unavailable && !missingAdjustment && <div>Partial coverage. Estimates include only verified amounts.</div>}
  </div>;
}

function Analytics({ data }) {
  const lynx = data.division.code === 'DIV_6';
  const dated = new Map();
  for (const row of data.rows.filter(service)) {
    const totals = dated.get(row.date) || { date: row.date };
    for (const field of ['coreCents', 'incentiveCents', 'amountCents']) {
      if (Number.isSafeInteger(row[field])) totals[field] = (totals[field] || 0) + row[field];
    }
    dated.set(row.date, totals);
  }
  return <>
    <div className="report-analytics">
      <TrendChart title={data.serviceSummary ? "Daily service income" : "Daily trip income"} rows={[...dated.values()].sort((a, b) => a.date.localeCompare(b.date))}
        choices={lynx ? [['amountCents', 'Estimated income', money]] :
          [['amountCents', 'Estimated income', money], ['coreCents', 'Core fare', money], ['incentiveCents', 'TUI incentive', money]]} />
      <Breakdown title={data.serviceSummary ? "Service income by operator" : "Trip income by operator"} format={money}
        rows={(data.byOperator || []).map(row => ({ label: row.name, value: row.incomeCents }))} />
    </div>
    {!lynx && (!data.serviceSummary || data.weekly.length > 0) && <section className="report-standards"><h3>Weekly TUI milestones</h3>
      <div className="tui-weeks">{data.weekly.map(week =>
        <WeeklyTui key={week.from} week={week} asOf={data.asOf || data.through} />)}</div>
      <p>{data.weekly.length ? 'Only verified time on the assigned incentive routes within the scheduled days and hours counts toward the weekly target. Time remaining rounds up to the next minute. Tier eligibility can change as more service is reported.'
        : 'Weekly TUI information is unavailable for this cycle.'}</p>
    </section>}
  </>;
}

function Ledger({ data, trips }) {
  const [filter, setFilter] = useState('all'), [search, setSearch] = useState(''), [page, setPage] = useState(1);
  const previous = data.previous.filter(row => service(row) === trips);
  const rows = data.rows.filter(row => service(row) === trips);
  const shown = filter === 'final' ? [...rows.filter(row => row.finalized), ...previous]
    : filter === 'working' ? rows.filter(row => !row.finalized) : rows;
  const results = shown.filter(row => [row.operator, row.route, row.date, row.label, filter === 'final' ? row.pushedReference || row.reference : row.reference]
    .some(value => String(value || '').toLowerCase().includes(search.toLowerCase().trim())))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.pickupAt || '').localeCompare(a.pickupAt || ''));
  const pages = Math.max(1, Math.ceil(results.length / pageSize)), current = Math.min(page, pages);
  const lynx = data.division.code === 'DIV_6';
  const headers = trips && data.serviceSummary ? ['Date', 'Operator', 'Service', 'Units', 'Rate', 'Est. income', 'Status']
    : trips && lynx ? ['Date', 'Operator', 'Service', 'Units', 'Signed rate', 'Est. income', 'Status']
    : trips ? ['Date', 'Trip', 'Operator', 'Route', 'Pickup', 'Drop-off', 'Miles', 'Core fare', 'TUI', 'Est. income', 'Status']
    : ['Date', 'Item', 'Operator', 'Treatment', 'Amount', 'Status'];
  return <>
    <div className="report-controls">
      <label>Accounting status<select value={filter} onChange={event => { setPage(1); setFilter(event.target.value); }}>
        <option value="all">All current lines</option><option value="working">Not Finalized</option><option value="final">Finalized</option>
      </select></label>
      <label>Search<input type="search" value={search} placeholder={trips ? 'Trip, route or operator' : 'Item or operator'}
        onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
      <span>{results.length.toLocaleString()} {results.length === 1 ? 'line' : 'lines'}{trips && data.division.timezone && ' · ' + data.division.timezone}</span>
    </div>
    {(lynx || data.serviceSummary) && trips && <p>Earnings are grouped by date and operator. View individual trips in Performance.</p>}
    {!!previous.length && <p className="provider-coverage">Some lines differ from the pushed VDP. The Finalized view shows the pushed amounts. Current estimates exclude superseded amounts.</p>}
    {!!results.length ? <>
      <ReportTable title={trips ? data.serviceSummary ? 'Service earnings' : 'Trip earnings' : 'Financial adjustments'} headers={headers}
        rows={results.slice((current - 1) * pageSize, current * pageSize)} cells={row => {
          const badge = <span className={'report-line-status' + (row.finalized ? ' finalized' : '')}>{status(row)}</span>;
          const amount = <strong>{money(row.amountCents)}</strong>;
          if (!trips) return [day(row.date), row.label, row.operator || '—', row.treatment, amount, badge];
          if (data.serviceSummary) {
            const units = row.amountCents == null && ('trips' in row || 'hours' in row)
              ? [row.trips != null && quantity(row.trips) + ' trips', row.hours != null && quantity(row.hours) + ' hr'].filter(Boolean).join(' · ') || 'Pending'
              : quantity(row.quantity) + ' ' + row.unit + (row.quantity === 1 ? '' : 's');
            return [day(row.date), row.operator || '—', row.basis, units, money(row.rateCents), amount, badge];
          }
          if (lynx) return [day(row.date), row.operator || '—', row.basis,
            quantity(row.quantity) + ' ' + row.unit + (row.quantity === 1 ? '' : 's'),
            money(row.rateCents), amount, badge];
          const reference = row.kind === 'summary' ? <>{quantity(row.quantity)} {row.unit}(s)<small>Summary only</small></>
            : filter === 'final' ? row.pushedReference || row.reference : row.reference;
          return [day(row.date), reference, row.operator || '—', row.route || '—',
            clock(row.pickupAt, data.division.timezone), clock(row.dropoffAt, data.division.timezone),
            quantity(row.miles), <>{money(row.coreCents)}{row.band && <small>{row.band}</small>}</>,
            <>{row.incentiveCents == null ? '—' : money(row.incentiveCents)}{row.tier > 0 && <small>{row.tier}% tier</small>}</>,
            <>{amount}{row.amountCents !== null && (row.incentiveCents === null || row.miles == null) && <small>Partial</small>}</>, badge];
        }} />
      <ReportPages page={current} pages={pages} onChange={setPage} />
    </> : <p className="provider-empty">{search || filter !== 'all' ? 'No lines match these filters.' : trips
      ? 'No trip earnings are available for this cycle yet.' : 'No adjustments reported for this cycle.'}</p>}
  </>;
}

export default function ProviderFinancials({ onSessionExpired, profile, onProfile }) {
  const [query, setQuery] = useState(profile ? { profile } : {}), [tab, setTab] = useState('trips');
  const select = key => { onProfile?.(key); setQuery(key ? { profile: key } : {}); };
  const result = useProviderReport('/provider/financials', query, onSessionExpired);
  const { data } = result;
  return <section className="provider-performance provider-financials" aria-label="Your financials">
    <div className="provider-section-heading"><h2>Financials</h2>
      <p>A line is Finalized when accounting pushes it to your VDP. All other amounts are estimates.</p>
    </div>
    <ReportStatus {...result} label="financials" reset={Object.keys(query).length ? () => select(null) : null} />
    {data && <>
      <div className="report-controls">
        {data.profiles.length > 1 && <label>Profile<select value={data.profile} onChange={event => select(event.target.value)}>
          {data.profiles.map(row => <option key={row.key} value={row.key}>{row.name} · {row.divisionName}</option>)}
        </select></label>}
        <label>Service cycle<select value={data.cycle.id} onChange={event => setQuery({ profile: data.profile, cycle: event.target.value })}>
          {data.cycles.map(row => <option key={row.id} value={row.id}>{cycleLabel(row)}</option>)}
        </select></label>
        <span>{data.provider.name} · Through {day(data.through)}</span>
      </div>
      {!data.completedTrips && !data.rows.length ? <p className="provider-empty">No trips or financial entries reported for this cycle.</p> : <div className="provider-metrics">
        {[[ data.division.code === 'DIV_6' || data.serviceSummary ? 'Estimated service income' : 'Estimated trip income', data.incomeCents ], ['Credits less deductions', data.adjustmentsCents], ['Estimated subtotal', data.subtotalCents]]
          .map(([label, value]) => <div key={label}><span>{label}</span><strong>{money(value)}</strong></div>)}
      </div>}
      <div className="report-freshness"><span>{Number.isFinite(data.completedTrips) ? quantity(data.completedTrips) + ' completed trips' : 'Trip count unavailable'}</span>
        <span>{data.pushedAt ? 'Last pushed ' + new Date(data.pushedAt).toLocaleDateString('en-US') : 'Accounting has not pushed this cycle yet.'}</span></div>
      <Coverage data={data} />
      <ReportTabs label="Financial reports" choices={[['trips', data.serviceSummary ? 'Service earnings' : 'Trip earnings'], ['adjustments', 'Adjustments & leases'], ['analytics', 'Charts & analytics']]} value={tab} onChange={setTab} />
      {tab === 'analytics' ? <Analytics data={data} /> : <Ledger key={tab} data={data} trips={tab === 'trips'} />}
    </>}
  </section>;
}
