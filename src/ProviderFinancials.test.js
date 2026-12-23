import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ProviderFinancials from './ProviderFinancials';
import ProviderPortal from './ProviderPortal';
import ProviderPerformance from './ProviderPerformance';

const division = { id: 'd', name: 'Austin', timezone: 'America/Chicago' };
const provider = { id: 'p', name: 'Transit', summary: { completedTrips: 1 } };
const cycle = { id: 'VDP-2026-11-30', startDate: '2026-11-30', endDate: '2026-12-13' };
const profile = 'd:p';
const entry = { date: '2026-12-01', operator: 'Casey', kind: 'trip', reference: '00342', route: '301',
  coreCents: 1690, incentiveCents: 130, amountCents: 1820, tier: 90, miles: 4, finalized: false };
const data = { profile, profiles: [{ key: profile }], division, provider, cycle, cycles: [cycle], completedTrips: 1,
  through: '2026-12-05', previous: [], version: 'first', incomeCents: 1820, adjustmentsCents: 0, subtotalCents: 1820,
  rows: [entry, { kind: 'adjustment', date: entry.date, label: 'Toll', treatment: 'expense', amountCents: 250, finalized: true }],
  weekly: [{ from: cycle.startDate, to: '2026-12-06', attainment: .92, target: 50, targetSource: 'compass_master', additionalHours: 4, hours: 46, tier: '90% TUI tier',
    milestones: [{ minPercent: 90, requiredHours: 45, reached: true, remainingMinutes: 0 },
      { minPercent: 98, requiredHours: 49, reached: false, remainingMinutes: 180 }] }] };
const ok = body => ({ ok: true, status: 200, json: async () => body });
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

test('closed route comparisons load only on Performance analytics and explain missing history',async()=>{
  const period={from:'2026-11-16',to:'2026-11-29'};
  global.fetch=jest.fn(async url=>url.includes('/closures?') ? ok({priced:1,additionalCents:12600,averageAdditionalCents:12600,weeks:[{
      from:'2026-11-23',target:50,holidayDates:['2026-11-26'],attainment:.86,projected:.94,tierGainCents:2600,additionalCents:12600,
      rows:[{route:'301',date:'2026-11-25',label:'Early Route Closure',sampleRoutes:9,mileageRoutes:7,averageTrips:11,completedTrips:6,
        extraTrips:5,additionalHours:4,projected:.94,tier:0,projectedTier:90,additionalCents:10000},
        {route:'302',date:'2026-11-24',label:'Closed to Cover Another Route',reason:'Insufficient same-day routes'}],
    }]}) : ok({...data,period,
    standards:{exceptions:[{route:'301',field:'breakMinutes',value:0,paidMinutes:30,effectiveFrom:'2026-11-23',dates:['2026-11-25']},
      {route:'303',field:'revenueRatio',value:.95,effectiveFrom:'2026-11-24',dates:['2026-11-24']}]},division:{...division,code:'DIV_13'},operators:[],
    provider:{...provider,summary:{closures:2}},daily:[]}));
  render(<ProviderPerformance />);
  const analytics=await screen.findByRole('button',{name:'Charts & analytics'});
  expect(global.fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(analytics);
  const panel=within(await screen.findByRole('region',{name:'Closed route earnings'}));
  expect(await panel.findByText('Route 301')).toBeInTheDocument();
  for (const label of ['$100.00','$26.00','5 extra trips · 9 open routes sampled','Verified mileage from 7 of 9 routes','1 of 2',
    'TUI 86.0% → 94.0%','Core rate → 90% tier','Holiday-adjusted target · 50 h','Insufficient same-day routes']) {
    expect(panel.getByText(label)).toBeInTheDocument();
  }
  expect(screen.getByText(/Route 301 · 30 min paid break/)).toBeInTheDocument();
  expect(screen.getByText(/Route 303 · Revenue ratio 95.0%/)).toBeInTheDocument();
  expect(panel.queryByText(/fare/i)).not.toBeInTheDocument();
  expect(global.fetch.mock.calls[1][0]).toContain('/performance/closures?profile=d%3Ap&from=2026-11-16&to=2026-11-29');
});

test('LYNX income shows daily units and signed rates without TUI or assumed fuel and cash', async () => {
  const lynx = {...data,division:{...division,code:'DIV_6'},completedTrips:3,incomeCents:6600,
    ticketsPending:true, fuelPending:true, subtotalCents:null, adjustmentsCents:null,weekly:[],
    rows:[{kind:'summary',date:'2026-12-01',operator:'Casey',unit:'trip',quantity:3,rateCents:2200,
      basis:'Reported completed trips',amountCents:6600,coreCents:6600,finalized:false}]};
  global.fetch=jest.fn(async()=>ok(lynx));
  render(<ProviderFinancials/>);
  await screen.findByText('3 completed trips');
  expect(screen.getByText('3 trips')).toBeInTheDocument();
  expect(screen.getByText('$22.00')).toBeInTheDocument();
  expect(screen.getAllByText('$66.00')).toHaveLength(2);
  expect(screen.getByText(/Returned tickets and collected cash/)).toBeInTheDocument();
  expect(screen.getByText(/Fuel reimbursement is pending/)).toBeInTheDocument();
  expect(screen.queryByText(/TUI/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Charts & analytics'));
  expect(screen.queryByText(/TUI/)).not.toBeInTheDocument();
});

test('financials separates pushed and estimated amounts and has trip and weekly analytics', async () => {
  global.fetch = jest.fn(async () => ok({ ...data, pushedAt: '2026-12-04T17:00:00Z',
    previous: [{ ...entry, amountCents: 1690, incentiveCents: 0, finalized: true }] }));
  render(<ProviderFinancials />);
  const region = await screen.findByRole('region', { name: 'Trip earnings' });
  expect(within(region).getByText('00342')).toBeInTheDocument();
  expect(within(region).getByText('Not Finalized')).toBeInTheDocument();
  expect(within(region).getByText('$18.20')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Accounting status'), { target: { value: 'final' } });
  expect(within(region).getByText('Finalized')).toBeInTheDocument();
  expect(within(region).queryByText('$18.20')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Adjustments & leases' }));
  expect(screen.getByText('Toll')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Charts & analytics' }));
  expect(screen.getByText('92.0%')).toBeInTheDocument();
  expect(screen.getByText('Additional service excluded from TUI · 4 hr')).toBeInTheDocument();
  expect(screen.getByText('Compass Monday assignment hours')).toBeInTheDocument();
  expect(screen.getByText('45 hr')).toBeInTheDocument();
  expect(screen.getByText('✓ Reached')).toBeInTheDocument();
  expect(screen.getByText('Next · 3 hr to go')).toBeInTheDocument();
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '92');
  expect(screen.getByRole('button', { name: 'Dec 1 · $18.20' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Daily trip income metric'), { target: { value: 'incentiveCents' } });
  expect(screen.getByRole('button', { name: 'Dec 1 · $1.30' })).toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('TUI milestones distinguish past shortfalls, incomplete clocks and the highest tier', async () => {
  const week = data.weekly[0];
  const pending = { ...week, from: '2026-12-07', to: cycle.endDate, attainment: null, tier: 'Eligibility review',
    milestones: week.milestones.map(item => ({ ...item, reached: null, remainingMinutes: null })) };
  global.fetch = jest.fn().mockResolvedValueOnce(ok({ ...data, asOf: '2026-12-11', weekly: [week, pending] }))
    .mockResolvedValueOnce(ok({ ...data, weekly: [{ ...week, attainment: .98, hours: 49, tier: '98% TUI tier',
      milestones: week.milestones.map(item => ({ ...item, reached: true, remainingMinutes: 0 })) }] }));
  render(<ProviderFinancials />);
  fireEvent.click(await screen.findByRole('button', { name: 'Charts & analytics' }));
  expect(screen.getByText('3 hr short')).toBeInTheDocument();
  expect(screen.queryByText(/to go/)).not.toBeInTheDocument();
  const incomplete = within(screen.getByRole('region', { name: 'TUI for Dec 7 – Dec 13' }));
  expect(incomplete.queryByRole('progressbar')).not.toBeInTheDocument();
  expect(incomplete.queryByText(/Reached/)).not.toBeInTheDocument();
  fireEvent.focus(window);
  expect(await screen.findByText('Top tier reached')).toBeInTheDocument();
  expect(screen.getAllByText('✓ Reached')).toHaveLength(2);
});

test('the chart picks up holiday targets and removal on refresh, even during an adjustment outage', async () => {
  const adjusted = { ...data.weekly[0], target: 48, attainment: 46 / 48,
    holiday: { dates: ['2026-12-01'], originalHours: 50, excludedHours: 2 },
    milestones: [{ minPercent: 90, requiredHours: 43.2, reached: true, remainingMinutes: 0 },
      { minPercent: 98, requiredHours: 47.04, reached: false, remainingMinutes: 63 }] };
  global.fetch = jest.fn().mockResolvedValueOnce(ok(data))
    .mockResolvedValueOnce(ok({ ...data, unavailable: true, version: null, weekly: [adjusted] }))
    .mockResolvedValueOnce(ok({ ...data, version: 'removed' }));
  render(<ProviderFinancials />);
  fireEvent.click(await screen.findByRole('button', { name: 'Charts & analytics' }));
  expect(screen.queryByText(/Holiday calculation/)).not.toBeInTheDocument();
  fireEvent.focus(window);
  expect(await screen.findByText('Holiday calculation · Dec 1')).toBeInTheDocument();
  expect(screen.getByText('50 hr − 2 hr excluded = 48 hr target')).toBeInTheDocument();
  expect(screen.getByText('46 of 48 qualifying hours')).toBeInTheDocument();
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '95.8%');
  expect(screen.getByText('43.2 hr')).toBeInTheDocument();
  expect(screen.getByText('Next · 1 hr 3 min to go')).toBeInTheDocument();
  fireEvent.focus(window);
  expect(await screen.findByText('46 of 50 qualifying hours')).toBeInTheDocument();
  expect(screen.queryByText(/Holiday calculation/)).not.toBeInTheDocument();
  expect(screen.getByText('Next · 3 hr to go')).toBeInTheDocument();
});

test('a fully excluded week keeps worked hours without a misleading percentage or tier', async () => {
  const week = { ...data.weekly[0], target: 0, attainment: null, tier: 'No TUI target', milestones: [],
    holiday: { dates: ['2026-12-01', '2026-12-02'], originalHours: 50, excludedHours: 50 } };
  global.fetch = jest.fn(async () => ok({ ...data, weekly: [week] }));
  render(<ProviderFinancials />);
  fireEvent.click(await screen.findByRole('button', { name: 'Charts & analytics' }));
  expect(screen.getByText('Holiday calculation · Dec 1, Dec 2')).toBeInTheDocument();
  expect(screen.getByText('All scheduled hours excluded. No TUI tier applies.')).toBeInTheDocument();
  expect(screen.getByText('46 qualifying hours')).toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  expect(screen.queryByText(/Reached|to go/)).not.toBeInTheDocument();
});

test('reports base earnings immediately, explains missing duty times, and refreshes partial progress without awarding a tier', async () => {
  const week = { ...data.weekly[0], hours: 46, attainment: null, recordedAttainment: .92, tier: 'Eligibility review',
    clockCoverage: { missing: 2, dates: ['2026-12-01', '2026-12-02'] },
    milestones: data.weekly[0].milestones.map(item => ({ ...item, reached: null, remainingMinutes: null })) };
  const incomplete = { ...data, partial: true, weekly: [week], incomeCents: 1690, subtotalCents: 1690,
    rows: [{ ...entry, incentiveCents: null, tier: null, amountCents: 1690 }] };
  global.fetch = jest.fn().mockResolvedValueOnce(ok(incomplete))
    .mockResolvedValueOnce(ok({ unchanged: true, activity: { stale: true } }))
    .mockResolvedValueOnce(ok({ ...data, version: 'updated', activity: { checkedAt: '2026-12-05T16:00:00Z' } }));
  render(<ProviderFinancials />);
  expect(await screen.findByText(/pullout and pull-in times for 2 duties/)).toHaveTextContent('Dec 1, Dec 2');
  expect(screen.getAllByText('$16.90').length).toBeGreaterThan(1);
  expect(screen.queryByText('Pending')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Charts & analytics' }));
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '92.0% from partial hours');
  expect(screen.queryByText('✓ Reached')).not.toBeInTheDocument();
  fireEvent.focus(window);
  expect(await screen.findByRole('alert')).toHaveTextContent('Compass refresh failed');
  fireEvent.focus(window);
  expect(await screen.findByText('✓ Reached')).toBeInTheDocument();
  expect(screen.queryByText(/pullout and pull-in times/)).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('version polls retain the last report on errors, then pick up an accounting push', async () => {
  jest.useFakeTimers();
  global.fetch = jest.fn().mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok({ unchanged: true }))
    .mockRejectedValueOnce(new Error('temporary outage')).mockResolvedValueOnce(ok({ ...data, version: 'next',
      pushedAt: '2026-12-05T10:00:00Z', rows: [{ ...entry, finalized: true }] }));
  render(<ProviderFinancials />);
  const region = await screen.findByRole('region', { name: 'Trip earnings' });
  const tick = () => act(async () => { jest.advanceTimersByTime(60000); });
  await tick();
  expect(global.fetch.mock.calls[1][0]).toContain('version=first');
  await tick();
  expect(screen.getByRole('alert')).toHaveTextContent('last available report');
  expect(within(region).getByText('Not Finalized')).toBeInTheDocument();
  await tick();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(within(region).getByText('Finalized')).toBeInTheDocument();
});

test('an adjustment interruption preserves estimates, but a recall or loss of access drops stale finalized lines', async () => {
  jest.useFakeTimers();
  const released = { ...data, rows: [{ ...entry, finalized: true }], pushedAt: '2026-12-05T10:00:00Z' };
  global.fetch = jest.fn().mockResolvedValueOnce(ok(released))
    .mockResolvedValueOnce(ok({ ...released, unavailable: true, rows: [], version: null }))
    .mockResolvedValueOnce(ok({ ...data, unavailable: true, version: null, pushedAt: null }))
    .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ message: 'Access removed.' }) });
  render(<ProviderFinancials />);
  const region = await screen.findByRole('region', { name: 'Trip earnings' });
  const tick = () => act(async () => { jest.advanceTimersByTime(60000); });
  await tick();
  expect(screen.getByRole('alert')).toHaveTextContent('last available report');
  expect(within(region).getByText('Finalized')).toBeInTheDocument();
  await tick();
  expect(within(region).getByText('Not Finalized')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await tick();
  expect(screen.queryByText('00342')).not.toBeInTheDocument();
});

test('three provider workspaces keep performance and financials available before delivery', async () => {
  global.fetch = jest.fn(async url => {
    if (url.endsWith('/profile')) return ok({ profiles: [{ division, provider }] });
    if (url.includes('/performance?')) return ok({ ...data, operators: [], period: { from: cycle.startDate, to: data.through },
      daily: [{ date: entry.date, completedTrips: 1 }], standards: { pickupWindowMinutes: 23 } });
    return ok(data);
  });
  render(<ProviderPortal user={{ role: 'provider', displayName: 'Transit' }} />);
  const nav = await screen.findByRole('group', { name: 'Provider workspace' });
  expect(within(nav).getAllByRole('button').map(button => button.textContent)).toEqual(['Performance', 'Financials', 'VDP Statements']);
  fireEvent.click(await screen.findByRole('button', { name: 'Charts & analytics' }));
  expect(screen.getByText('23 min')).toBeInTheDocument();
  fireEvent.click(within(nav).getByRole('button', { name: 'Financials' }));
  await waitFor(() => expect(screen.getByText('00342')).toBeInTheDocument());
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/statements'))).toBe(false);
});

test('an unpriced standard duty reports the observed units without implying a zero rate or a mileage fare', async () => {
  global.fetch = jest.fn(async () => ok({...data, division:{...division,code:'DIV_7'}, serviceSummary:true,
    partial:true, incomeCents:null, subtotalCents:null, weekly:[], rows:[{kind:'summary', date:entry.date,
      basis:'Schedule A pending', trips:3, hours:4, amountCents:null, rateCents:null}]}));
  render(<ProviderFinancials />);
  const region = await screen.findByRole('region', {name:'Service earnings'});
  expect(within(region).getByText('Schedule A pending')).toBeInTheDocument();
  expect(within(region).getByText(/3 trips.*4 hr/)).toBeInTheDocument();
  expect(within(region).queryByText('Miles')).toBeNull();
});
