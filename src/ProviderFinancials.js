import { useState } from 'react';
import { Breakdown, ReportPages, ReportStatus, ReportTable, ReportTabs, TrendChart, clock, day, money, percent, quantity, useProviderReport } from './ProviderReports';

const service = row => row.kind === 'trip' || row.kind === 'summary';
const cycleLabel = row => day(row.startDate) + ' – ' + day(row.endDate) + ', ' + row.endDate.slice(0, 4);
const status = row => row.finalized ? 'Finalized' : 'Not Finalized';
const pageSize = 30;

function Analytics({ data }) {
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
      <TrendChart title="Daily trip income" rows={[...dated.values()].sort((a, b) => a.date.localeCompare(b.date))}
        choices={[['amountCents', 'Estimated income', money], ['coreCents', 'Core fare', money], ['incentiveCents', 'TUI incentive', money]]} />
      <Breakdown title="Trip income by operator" format={money}
        rows={(data.byOperator || []).map(row => ({ label: row.name, value: row.incomeCents }))} />
    </div>
    <section className="report-standards"><h3>Weekly TUI progress</h3>
      {data.weekly.map(week => <div className="report-week" key={week.from}>
        <strong>{day(week.from)} – {day(week.to)}</strong>
        <span>{quantity(week.hours)} of {quantity(week.target)} qualifying hours</span>
        {Number.isFinite(week.attainment) ? <progress max="1" value={week.attainment} aria-label={'TUI for ' + day(week.from)} /> : <span>Awaiting inputs</span>}
        <strong>{percent(week.attainment)}</strong><span>{week.tier}</span>
      </div>)}
      <p>{data.weekly.length ? 'Trip income includes the core fare and any earned TUI increase. Weekly eligibility can change as more service is reported.'
        : 'Weekly TUI information is unavailable for this cycle.'}</p>
    </section>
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
  const headers = trips ? ['Date', 'Trip', 'Operator', 'Route', 'Pickup', 'Drop-off', 'Miles', 'Core fare', 'TUI', 'Est. income', 'Status']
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
    {!!previous.length && <p className="provider-coverage">Some lines differ from the pushed VDP. The Finalized view shows the pushed amounts. Current estimates exclude superseded amounts.</p>}
    {!trips && <p className="provider-operator-note">Credits increase the subtotal and deductions reduce it. Toll expenses are shown separately. Weekly leases appear after the service week ends.</p>}
    {!!results.length ? <>
      <ReportTable title={trips ? 'Trip earnings' : 'Financial adjustments'} headers={headers}
        rows={results.slice((current - 1) * pageSize, current * pageSize)} cells={row => {
          const badge = <span className={'report-line-status' + (row.finalized ? ' finalized' : '')}>{status(row)}</span>;
          const amount = <strong>{money(row.amountCents)}</strong>;
          if (!trips) return [day(row.date), row.label, row.operator || '—', row.treatment, amount, badge];
          const reference = row.kind === 'summary' ? <>{quantity(row.quantity)} {row.unit}(s)<small>Summary only</small></>
            : filter === 'final' ? row.pushedReference || row.reference : row.reference;
          return [day(row.date), reference, row.operator || '—', row.route || '—',
            clock(row.pickupAt, data.division.timezone), clock(row.dropoffAt, data.division.timezone),
            quantity(row.miles), <>{money(row.coreCents)}{row.band && <small>{row.band}</small>}</>,
            <>{money(row.incentiveCents)}{row.tier > 0 && <small>{row.tier}% tier</small>}</>,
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
      <div className="provider-metrics">
        {[[ 'Estimated trip income', data.incomeCents ], ['Credits less deductions', data.adjustmentsCents], ['Estimated subtotal', data.subtotalCents]]
          .map(([label, value]) => <div key={label}><span>{label}</span><strong>{money(value)}</strong></div>)}
      </div>
      <div className="report-freshness"><span>{quantity(data.completedTrips)} completed trips</span>
        <span>{data.pushedAt ? 'Last pushed ' + new Date(data.pushedAt).toLocaleDateString('en-US') : 'Accounting has not pushed this cycle yet.'}</span></div>
      {data.unavailable && <p className="provider-coverage">Adjustment data is unavailable. The subtotal is pending.</p>}
      {data.partial && <p className="provider-coverage">Some inputs are still pending. Estimates include only known amounts.</p>}
      <ReportTabs label="Financial reports" choices={[['trips', 'Trip earnings'], ['adjustments', 'Adjustments & leases'], ['analytics', 'Charts & analytics']]} value={tab} onChange={setTab} />
      {tab === 'analytics' ? <Analytics data={data} /> : <Ledger key={tab} data={data} trips={tab === 'trips'} />}
    </>}
  </section>;
}
