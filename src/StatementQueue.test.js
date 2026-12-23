import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import StatementQueue from './StatementQueue';
import { PermissionContext } from './Permissions';

const division = { id: 'division', code: 'DIV_13', name: 'Division 13', serviceType: 'standard' };
const cycle = { id: 'VDP-2026-11-16', startDate: '2026-11-16', endDate: '2026-11-29', submissionCloseDate: '2026-12-14', remittanceDate: '2026-12-18' };
const payee = { id: 'provider', type: 'provider', name: 'Example Transit' };
const summary = { completedTrips: 3, daysReported: 1 };
const document = { id: 'draft', version: 1, division, cycle, provider: payee, payee, summary, contentHash: 'hash', createdAt: '2026-12-05T12:00:00Z',
  calculation: { status: 'ready', knownSubtotalCents: 10000, estimatedCoreCents: 10000, gaps: [] }, totals: { creditsCents: 0, deductionsCents: 0, tollExpensesCents: 0, leaseCents: 0 },
  financial: { status: 'available' }, weekly: [], operators: [], daily: [], adjustments: [], terms: [], pending: [] };
const readyRow = { id: document.id, version: 1, contentHash: 'hash', payee, cycle, readiness: { ready: true, amountCents: 10000, gaps: [] }, status: 'ready', portalAvailable: true, questionCount: 0 };
const review = { id: 'review', by: { name: 'Accounting' }, amountCents: 10000, at: '2026-12-05T12:00:00Z' };
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const clone = value => JSON.parse(JSON.stringify(value));
let rows;
beforeEach(() => {
  sessionStorage.clear(); rows = [clone(readyRow)];
  global.fetch = jest.fn(async (url, options) => {
    if (url.includes('statement-options')) return response({ cycles: [cycle], payees: [payee], schedules: [], asOf: '2026-12-05' });
    if (url.endsWith('statement-runs')) return response({ accepted: true }, 202);
    if (url.includes('statement-queue')) return response({ rows: clone(rows), run: { running: false, errors: [] } });
    if (url.endsWith('statement-reviews')) { rows[0] = { ...rows[0], review, status: 'reviewed' }; return response(review, 201); }
    if (url.endsWith('statement-releases')) { rows[0] = { ...rows[0], status: 'released', release: { current: true, at: review.at } }; return response({ releases: [] }, 201); }
    if (url.includes('/statements?')) return response({ statements: [document] });
    if (url.endsWith('/statements/draft')) return response(document);
    if (url.endsWith('/statement-questions')) return response({ questions: [] });
    throw new Error('Unexpected fixture route ' + url);
  });
});
afterEach(() => jest.restoreAllMocks());

const termsGap = { code: 'contract_assignment', message: 'Payee terms are incomplete.', action: 'Check the signed rates.',
  destination: 'contracting', records: [{ date: cycle.startDate, through: cycle.endDate, reason: 'Missing rates' }] };
const warning = { code: 'compass_hours_discrepancy', message: 'Compare Monday hours.', severity: 'warning' };
const blocked = { ...readyRow, status: 'needs_data', readiness: { ready: false, gaps: [termsGap, warning] } };

test('Issues groups the selected cycle, filters records and routes staff to the dated recipient or VDP', async () => {
  const operator = { name: 'Independent recipient', type: 'operator', id: 'op' };
  const record = { payee: operator, date: '2026-11-26', reference: 'TOLL-20', field: 'Toll', amountCents: 87, reason: 'No dated assignment.' };
  const onResolve = jest.fn();
  rows = [blocked, { ...blocked, id: 'other', payee: { ...payee, id: 'two', name: 'Second Transit' },
    readiness: { ready: false, gaps: [{ code: 'financial_review', message: 'Verify tolls.', destination: 'assets', records: [record] }] } },
    { ...blocked, id: 'released', status: 'released', payee: { ...payee, name: 'Fixed version' } }];
  render(<StatementQueue division={division} onResolve={onResolve} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Issues' }));
  expect(await screen.findByText(/2 of 3 VDPs blocked/)).toBeInTheDocument();
  expect(screen.queryByText('Fixed version')).not.toBeInTheDocument();
  expect(screen.getByText(/Nov 16, 2026 – Nov 29, 2026/, { selector: 'strong' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open profile setup' }));
  expect(onResolve).toHaveBeenCalledWith({ destination: 'contracting', payee, cycle, record: termsGap.records[0] });
  fireEvent.change(screen.getByLabelText('Search issues'), { target: { value: 'TOLL-20' } });
  expect(screen.getByText(/Independent recipient.*\$0.87/)).toBeInTheDocument();
  expect(screen.queryByText('Missing rates')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open activity' }));
  expect(onResolve).toHaveBeenCalledWith({ destination: 'assets', payee: operator, cycle, record });
  fireEvent.change(screen.getByLabelText('Search issues'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('Severity'), { target: { value: 'warning' } });
  expect(screen.getByText('Compare Monday hours.')).toBeInTheDocument();
  expect(screen.queryByText('No dated assignment.')).not.toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([url]) => url.endsWith('statement-runs') || url.includes('/statements/'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Open VDP' }));
  expect(await screen.findByRole('article', { name: 'Statement for Example Transit' })).toBeInTheDocument();
});

test.each(['fixed', 'warning', 'failed'])('Refresh data stays on Issues and reports a %s cycle', async outcome => {
  rows = [blocked];
  const originalFetch = global.fetch.getMockImplementation();
  let run;
  global.fetch.mockImplementation(async (url, options) => {
    if (url.endsWith('statement-runs')) {
      run = { id: 'cycle-refresh', running: true, refreshing: true, errors: [] };
      return response({ run: clone(run) }, 202);
    }
    if (url.includes('statement-queue') && run) return response({ rows: clone(rows), run: clone(run) });
    return originalFetch(url, options);
  });
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Issues' }));
  await screen.findByText('Missing rates');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh data' }));
  expect(await screen.findByRole('button', { name: 'Refreshing…' })).toBeDisabled();
  await screen.findByText('Syncing data…');
  expect(screen.getByText('Missing rates')).toBeInTheDocument();
  const posts = global.fetch.mock.calls.filter(([url]) => url.endsWith('statement-runs'));
  expect(posts).toHaveLength(1);
  expect(JSON.parse(posts[0][1].body)).toEqual({ cycleId: cycle.id, refresh: true });
  if (outcome !== 'failed') rows = [{ ...readyRow, readiness: { ready: true, gaps: outcome === 'warning' ? [warning] : [] } }];
  run = { ...run, running: false, changed: 1, errors: outcome === 'failed' ? [{ message: 'Source unavailable.' }] : [] };
  fireEvent(window, new Event('focus'));
  expect(await screen.findByRole('button', { name: 'Refresh data' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Issues' })).toHaveAttribute('aria-pressed', 'true');
  if (outcome === 'failed') {
    expect(screen.getByText('Source unavailable.')).toBeInTheDocument();
    expect(screen.getByText('Missing rates')).toBeInTheDocument();
    expect(screen.getByText(/Refresh incomplete/)).toBeInTheDocument();
  } else {
    expect(screen.queryByText('Missing rates')).not.toBeInTheDocument();
    expect(screen.getByText(outcome === 'warning' ? /0 of 1 VDPs blocked/ : 'No open issues for this cycle.')).toBeInTheDocument();
  }
});

test('a failed refresh request remains visible when polling succeeds', async () => {
  rows = [blocked];
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Issues' }));
  await screen.findByText('Missing rates');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh data' }));
  expect(await screen.findByText(/The sync could not be confirmed/)).toBeInTheDocument();
  expect(screen.getByText(/Refresh incomplete/)).toBeInTheDocument();
  expect(screen.getByText('Missing rates')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Refresh data' })).toBeEnabled();
});

test('view-only staff see stale draft issues without refresh or edit permissions', async () => {
  rows = [{ ...readyRow, status: 'needs_refresh', holidaysChanged: true, readiness: { ready: false, gaps: [termsGap] } }];
  render(<PermissionContext.Provider value={{ role: 'staff', permissions: ['statements.view'] }}>
    <StatementQueue division={division} onResolve={jest.fn()} />
  </PermissionContext.Provider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Issues' }));
  expect(await screen.findByText('Holiday dates changed.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Open profile setup' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Refresh data' })).not.toBeInTheDocument();
});

test.each([
  [{ queued: true, phase: 'preparing' }, 'Holiday calculation queued behind the current calculation…'],
  [{ queued: false, phase: 'preparing' }, 'Loading stored cycle data…'],
  [{ queued: false, phase: 'calculating', currentPayee: 'Example Transit' }, 'Calculating holidays 1 / 3 · Example Transit…'],
])('holiday progress is visible after reopening and prevents duplicate submissions (%j)', async (progress, message) => {
  const original = global.fetch.getMockImplementation();
  global.fetch.mockImplementation(async (url, options) => url.includes('statement-queue')
    ? response({ rows, run: { id: 'holiday-run', kind: 'holiday', running: true, processed: 1, total: 3, errors: [], ...progress } }) : original(url, options));
  render(<StatementQueue division={division} />);
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Holiday calculation' })).toBeDisabled();
  expect(screen.getByRole('table', { name: 'VDP review queue' })).toBeInTheDocument();
});

test('Holiday calculation submits the chosen dates for the cycle and keeps the queue visible', async () => {
  const original = global.fetch.getMockImplementation();
  global.fetch.mockImplementation(async (url, options) => {
    if (url.includes('/statement-holidays')) return response(options.method === 'POST' ? { holiday: { id: 'holiday' }, run: { id: 'holiday-run', kind: 'holiday', running: true, processed: 0, total: 1, errors: [] } } : { id: null, dates: [] });
    return original(url, options);
  });
  render(<StatementQueue division={division} />);
  const button = await screen.findByRole('button', { name: 'Holiday calculation' });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Thu, Nov 26' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Fri, Nov 27' }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  await waitFor(() => expect(global.fetch.mock.calls.some(([url, options]) => url.endsWith('/statement-holidays') && options.method === 'POST')).toBe(true));
  const sent = global.fetch.mock.calls.find(([url, options]) => url.endsWith('/statement-holidays') && options.method === 'POST');
  expect(JSON.parse(sent[1].body)).toEqual({ cycleId: cycle.id, expectedId: null, dates: ['2026-11-26', '2026-11-27'] });
  expect(screen.getByRole('table', { name: 'VDP review queue' })).toBeInTheDocument();
});

test('holiday completion reloads the independent draft and reports actual reductions', async () => {
  const original = global.fetch.getMockImplementation(); let run = null, finished = false;
  const independent = { type: 'operator', id: 'operator', name: 'Ellen Westra Mireles' };
  const transition = { operatorName: independent.name, providerName: 'CBJ', effectiveFrom: '2026-12-07' };
  rows = [{ ...readyRow, payee: independent, portalAvailable: false, payeeTransition: transition }];
  const ownDocument = { ...document, provider: independent, payee: independent, payeeTransition: transition,
    weekly: [{ from: '2026-11-23', to: '2026-11-29', contractedHours: 57.5, tui: { hours: 35.9 }, attainment: .6243, tier: 'Core rate', summary, calculation: {} }],
    calculation: { ...document.calculation, version: 14, lines: [], tui: { rows: [] }, tripDetails: [], incentiveComplete: true } };
  global.fetch.mockImplementation(async (url, options) => {
    if (url.includes('/statement-holidays')) {
      if (options.method !== 'POST') return response({ id: null, dates: [] });
      run = { id: 'holiday-run', kind: 'holiday', running: true, processed: 0, total: 1, errors: [] };
      return response({ holiday: { id: 'holiday' }, run });
    }
    if (url.includes('statement-queue')) return response({ rows: clone(rows), run });
    if (url.endsWith('/statements/draft')) return response(!finished ? ownDocument : { ...ownDocument, contentHash: 'holiday-hash',
      holidayCalculation: { dates: ['2026-11-26', '2026-11-27'] }, weekly: [{ ...ownDocument.weekly[0], contractedHours: 34.5,
        holiday: { originalHours: 57.5, excludedHours: 23 }, attainment: 1, tier: '98% TUI tier' }] });
    return original(url, options);
  });
  render(<StatementQueue division={division} />);
  await screen.findByRole('button', { name: 'Open VDP' });
  fireEvent.change(screen.getByLabelText('Search providers'), { target: { value: 'CBJ' } });
  expect(screen.getByRole('button', { name: 'Open VDP' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open VDP' }));
  await screen.findByRole('article', { name: 'Statement for Ellen Westra Mireles' });
  fireEvent.click(screen.getByRole('button', { name: 'Holiday calculation' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Thu, Nov 26' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Fri, Nov 27' }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  await screen.findByText('Calculating holidays 0 / 1…');
  finished = true; rows[0] = { ...rows[0], contentHash: 'holiday-hash' };
  run = { ...run, running: false, changed: 1, unchanged: 0, processed: 1, holidayResults: { reduced: 1, pending: 0 } };
  fireEvent(window, new Event('focus'));
  await screen.findByText('Holiday calculation complete. 1 VDP updated; 0 unchanged. 1 with holiday-hour reductions.');
  expect(await screen.findByRole('row', { name: /Nov 23, 2026 57.5 23 34.5 35.9 100%/ })).toBeInTheDocument();
});

test('one updating draft reloads changed content under the same ID without showing draft history', async () => {
  const original = global.fetch.getMockImplementation(); let changed = false;
  global.fetch.mockImplementation(async (url, options) => url.endsWith('/statements/draft') && changed
    ? response({ ...document, contentHash: 'new-hash', totals: { ...document.totals, tollExpensesCents: 207 } }) : original(url, options));
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open VDP' }));
  await screen.findByRole('article', { name: 'Statement for Example Transit' });
  expect(screen.queryByText(/Saved versions/)).not.toBeInTheDocument();
  changed = true; rows[0] = { ...rows[0], contentHash: 'new-hash', version: 2 };
  fireEvent(window, new Event('focus'));
  expect(await screen.findByText('$2.07')).toBeInTheDocument();
});

test('staff can pull back the pushed statement without deleting it', async () => {
  rows[0] = { ...readyRow, review, status: 'released', release: { id: 'release', current: true } };
  const original = global.fetch.getMockImplementation();
  global.fetch.mockImplementation(async (url, options) => {
    if (url.endsWith('/statement-releases/release/recall')) { rows[0] = { ...rows[0], status: 'reviewed', release: { ...rows[0].release, current: false, recall: { id: 'recall' } } }; return response({ id: 'recall' }); }
    return original(url, options);
  });
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open VDP' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Pull back from provider' }));
  expect(await screen.findByText('VDP pulled back from the provider portal.')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Pull back from provider' })).not.toBeInTheDocument());
});

test('a linked operator finds the existing provider draft by either name', async () => {
  rows = [{ ...readyRow, relatedOperator: { id: 'operator', name: 'Former Independent' } }];
  render(<StatementQueue division={division} />);
  const search = await screen.findByLabelText('Search providers');
  for (const name of ['Former Independent', 'Example Transit']) {
    fireEvent.change(search, { target: { value: name } });
    expect(screen.getAllByRole('button', { name: 'Open VDP' })).toHaveLength(1);
    expect(screen.getByText('Linked operator: Former Independent')).toBeInTheDocument();
  }
});

test('an empty Division 6 cycle starts once, then reads saved drafts on focus',async()=>{
  rows=[];
  let started=false;
  const existing=global.fetch;
  global.fetch=jest.fn(async(url,options)=>{
    if(url.endsWith('statement-runs')){
      started=true;
      return response({run:{id:'initial',phase:'preparing',running:true,errors:[]}},202);
    }
    if(url.includes('statement-queue'))return response({rows:started?[readyRow]:[],run:null});
    return existing(url,options);
  });
  render(<StatementQueue division={{...division,code:'DIV_6'}}/>);
  await screen.findByText(/Loading Compass service/);
  fireEvent(window,new Event('focus'));
  await screen.findByRole('button',{name:'Open VDP'});
  const starts=global.fetch.mock.calls.filter(([url])=>url.endsWith('statement-runs'));
  expect(starts).toHaveLength(1);
  expect(JSON.parse(starts[0][1].body)).toEqual({cycleId:cycle.id,refresh:false});
});

test('LYNX shows Compass activity while VDPs are being calculated without exposing draft actions',async()=>{
  const existing=global.fetch;
  const metrics = {completedTrips:3164, revenueHours:100.123, otpPct:0.937};
  let ready=false;
  global.fetch=jest.fn(async(url,options)=>{
    if(url.includes('statement-queue'))return response(ready
      ? {rows:[{...readyRow,performance:metrics}],run:{running:false,errors:[]}}
      : {rows:[],pending:[{payee,performance:metrics}],run:{phase:'assignments',running:true,errors:[]}});
    return existing(url,options);
  });
  render(<StatementQueue division={{...division,code:'DIV_6'}}/>);
  await screen.findByText('3,164 completed trips');
  expect(screen.getByText('100.12')).toBeInTheDocument();
  expect(screen.getByText('93.7%')).toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.queryByText('Open VDP')).not.toBeInTheDocument();
  ready=true;
  fireEvent(window,new Event('focus'));
  await screen.findByText('Open VDP');
  expect(screen.getAllByText('3,164')).toHaveLength(1);
  expect(screen.queryByText('Calculating VDP…')).not.toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([url])=>url.endsWith('statement-runs'))).toBe(false);
});

test('LYNX distinguishes incomplete counts and updates the visible total when searching',async()=>{
  rows=[{...readyRow,performance:{completedTrips:0}}, {...readyRow,id:'second',payee:{...payee,id:'two',name:'Other Fleet'},performance:{completedTrips:null}}];
  render(<StatementQueue division={{...division,code:'DIV_6'}}/>);
  await screen.findByText('0 completed trips');
  expect(screen.getByText(/Partial coverage/)).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'Other Fleet'}});
  expect(screen.getByText('Trip counts pending')).toBeInTheDocument();
  expect(screen.queryByText('0 completed trips')).not.toBeInTheDocument();
});

test('opening and polling a Division 13 queue only reads saved results',async()=>{
  let clock=Date.now();jest.spyOn(Date,'now').mockImplementation(()=>clock);
  render(<StatementQueue division={division}/>);
  await screen.findByRole('button',{name:'Open VDP'});
  const runs=()=>global.fetch.mock.calls.filter(([url])=>url.endsWith('statement-runs'));
  expect(runs()).toHaveLength(0);
  const before=global.fetch.mock.calls.filter(([url])=>url.includes('statement-queue')).length;
  clock+=61000;fireEvent(window,new Event('focus'));
  await waitFor(()=>expect(global.fetch.mock.calls.filter(([url])=>url.includes('statement-queue')).length).toBeGreaterThan(before));
  expect(runs()).toHaveLength(0);
  fireEvent(window,new Event('focus'));
  expect(runs()).toHaveLength(0);
});

test('automatic cycle drafts lead through accounting review to individual provider release without amount editing', async () => {
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open VDP' }));
  await screen.findByRole('article', { name: 'Statement for Example Transit' });
  expect(global.fetch.mock.calls.some(([url, options]) => url.endsWith('statement-runs') && options.method === 'POST')).toBe(false);
  expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Mark reviewed' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Push to provider' }));
  await screen.findByText('1 VDP pushed to provider portals.');
  const body = JSON.parse(global.fetch.mock.calls.find(([url]) => url.endsWith('statement-releases'))[1].body);
  expect(body).toEqual({ entries: [{ statementId: 'draft', reviewId: 'review' }] });
  expect(await screen.findByText(/Awaiting provider/)).toBeInTheDocument();
});

test('batch selection includes only reviewed providers with portal access, excluding independent and missing-data VDPs', async () => {
  rows = [{ ...readyRow, review, status: 'reviewed' }, { ...readyRow, id: 'individual', payee: { id: 'operator', type: 'operator', name: 'Independent Operator' }, review, status: 'reviewed', portalAvailable: false },
    { ...readyRow, id: 'missing', payee: { id: 'missing', type: 'provider', name: 'Needs Data' }, status: 'needs_data', readiness: { ready: false, gaps: [{ code: 'miles', message: 'Missing mileage' }] } }];
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Select all reviewed providers (1)' }));
  expect(screen.getByRole('checkbox', { name: 'Select Independent Operator' })).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: 'Select Needs Data' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Push selected (1)' }));
  await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url.endsWith('statement-releases'))).toBe(true));
  expect(JSON.parse(global.fetch.mock.calls.find(([url]) => url.endsWith('statement-releases'))[1].body).entries).toHaveLength(1);
});

test('an incomplete Pivit import has a specific status and still protects review until refreshed', async () => {
  rows[0] = { ...readyRow, status: 'needs_data', readiness: { ready: false, amountCents: 10000,
    gaps: [{ code: 'tui_attendance', records: [{ issueKind: 'pivit_timing_import', date: '2026-11-18', route: '309' }] }] } };
  render(<StatementQueue division={division} />);
  expect(await screen.findByText('Awaiting Pivit refresh')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open VDP' }));
  expect(await screen.findByRole('button', { name: 'Mark reviewed' })).toBeDisabled();
  expect(screen.getByText('Awaiting Pivit refresh')).toBeInTheDocument();
});

test('missing inputs block review and offer a compact download; read-only staff cannot review or release', async () => {
  const onResolve = jest.fn(); rows[0] = { ...readyRow, status: 'needs_data', readiness: { ready: false, amountCents: 10000, gaps: [{ code: 'core_rate', category: 'Contract settings', message: 'Enter provider rates', action: 'Complete the profile terms.', destination: 'contracting' }] } };
  const { unmount } = render(<StatementQueue division={division} onResolve={onResolve} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open VDP' }));
  expect(await screen.findByRole('button', { name: 'Mark reviewed' })).toBeDisabled();
  const card = within(screen.getByRole('region', { name: 'Items to resolve' }));
  expect(card.getByRole('button', { name: 'Download Excel' })).toBeInTheDocument();
  expect(card.queryByRole('table')).not.toBeInTheDocument();
  expect(onResolve).not.toHaveBeenCalled();
  unmount(); sessionStorage.clear(); rows = [readyRow];
  render(<PermissionContext.Provider value={{ role: 'staff', permissions: ['statements.view'] }}><StatementQueue division={division} /></PermissionContext.Provider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Open VDP' }));
  await screen.findByRole('article', { name: 'Statement for Example Transit' });
  expect(screen.queryByRole('button', { name: 'Mark reviewed' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Push to provider' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sync now' })).not.toBeInTheDocument();
});

test.each(['changed', 'unchanged', 'failed'])('Sync now preserves the open VDP and reports a %s result without restarting automatic generation', async outcome => {
  const originalFetch = global.fetch.getMockImplementation();
  let run = null;
  global.fetch.mockImplementation(async (url, options) => {
    if (url.endsWith('statement-runs') && JSON.parse(options.body).refresh) {
      run = { id: 'manual-sync', running: true, refreshing: true, queued: false, total: 1, processed: 0, changed: 0, unchanged: 0, errors: [] };
      return response({ accepted: true, run: clone(run) }, 202);
    }
    if (url.includes('statement-queue') && run) return response({ rows: clone(rows), run: clone(run) });
    if (url.endsWith('/statements/draft-v2')) return response({ ...document, id: 'draft-v2', version: 2 });
    return originalFetch(url, options);
  });
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open VDP' }));
  await screen.findByRole('article', { name: 'Statement for Example Transit' });
  fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
  expect(await screen.findByRole('button', { name: 'Syncing…' })).toBeDisabled();
  expect(screen.getByRole('article', { name: 'Statement for Example Transit' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mark reviewed' })).toBeDisabled();
  const posts = global.fetch.mock.calls.filter(([url]) => url.endsWith('statement-runs'));
  expect(posts).toHaveLength(1);
  expect(JSON.parse(posts[0][1].body)).toEqual({ cycleId: cycle.id, refresh: true, statementId: 'draft' });
  run = { ...run, running: false, completedAt: '2026-12-07T19:30:00Z', processed: 1,
    changed: outcome === 'changed' ? 1 : 0, unchanged: outcome === 'unchanged' ? 1 : 0,
    errors: outcome === 'failed' ? [{ message: 'Source data could not be loaded. The previous VDP is retained.' }] : [] };
  if (outcome === 'changed') rows = [{ ...readyRow, id: 'draft-v2', version: 2 }];
  fireEvent(window, new Event('focus'));
  const message = outcome === 'changed' ? 'Sync complete. 1 VDP updated.' : outcome === 'unchanged'
    ? 'Sync complete. No changes found in the warehouse.' : 'Sync finished with errors. Previous VDPs were retained where data could not be refreshed.';
  await screen.findByText(message);
  expect(screen.getByRole('button', { name: 'Sync now' })).toBeEnabled();
  expect(await screen.findByRole('article', { name: 'Statement for Example Transit' })).toBeInTheDocument();
  expect(global.fetch.mock.calls.filter(([url]) => url.endsWith('statement-runs'))).toHaveLength(1);
  expect(screen.queryByText('Loading automatic VDPs…')).not.toBeInTheDocument();
});

test.each(['restarted', 'another-sync'])('manual sync resolves after the server has %s instead of leaving a permanent spinner', async outcome => {
  const originalFetch = global.fetch.getMockImplementation(); let requested = false, finished = false;
  const ownRun = { id: 'own-sync', running: true, refreshing: true, errors: [], changed: 0 };
  global.fetch.mockImplementation(async (url, options) => {
    if (url.endsWith('statement-runs') && JSON.parse(options.body).refresh) { requested = true; return response({ accepted: true, run: ownRun }, 202); }
    if (url.includes('statement-queue') && requested) return response({ rows: clone(rows), run: !finished ? ownRun : outcome === 'restarted' ? null
      : { id: 'another-sync', running: false, errors: [], completed: [{ ...ownRun, running: false }] } });
    return originalFetch(url, options);
  });
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open VDP' }));
  await screen.findByRole('article', { name: 'Statement for Example Transit' });
  fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
  await screen.findByRole('button', { name: 'Syncing…' });
  finished = true; fireEvent(window, new Event('focus'));
  await screen.findByText(outcome === 'restarted' ? 'Sync was interrupted. Sync again to update this VDP.' : 'Sync complete. No changes found in the warehouse.');
  expect(screen.getByRole('button', { name: 'Sync now' })).toBeEnabled();
});

test('staff can add a charge with a subtotal preview and void it with a staff reason',async()=>{
  const original = global.fetch.getMockImplementation();
  let draft = {...document,status:'draft'};
  const posts = [];
  global.fetch.mockImplementation(async (url,options) => {
    if (url.endsWith('/statements/draft')) return response(draft);
    if (!url.endsWith('/statement-adjustments')) return original(url,options);
    const body = JSON.parse(options.body);
    posts.push(body);
    const contentHash = 'new-'+posts.length;
    const entry = {...body,id:'line-'+posts.length,createdAt:review.at,createdBy:{name:'Accounting'}};
    draft = {...draft,contentHash,adjustmentHistory:[...(draft.adjustmentHistory||[]),entry]};
    rows[0] = {...readyRow,contentHash};
    return response({id:draft.id,contentHash},201);
  });
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button',{name:'Open VDP'}));
  fireEvent.click(await screen.findByRole('button',{name:'Add charge'}));
  const set = (label,value) => fireEvent.change(screen.getByLabelText(label),{target:{value}});
  set('Adjustment date',cycle.endDate);
  set('Amount ($)','12.345');
  set('Description shown on the statement','Replacement key');
  fireEvent.click(screen.getByRole('button',{name:'Save charge'}));
  expect(screen.getByRole('alert')).toHaveTextContent('two decimal places');
  expect(posts).toHaveLength(0);
  set('Amount ($)','12.34');
  expect(screen.getByText('Subtotal $100.00 → $87.66')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Save charge'}));
  fireEvent.click(await screen.findByText('Adjustment history'));
  expect(posts[0]).toEqual({statementId:'draft',contentHash:'hash',kind:'charge',payeeType:'provider',payeeId:'provider',
    date:cycle.endDate,amountCents:1234,description:'Replacement key'});
  fireEvent.click(screen.getByRole('button',{name:'Void'}));
  set('Reason for voiding (staff only)','Issued in error');
  fireEvent.click(screen.getByRole('button',{name:'Confirm void'}));
  await screen.findByText(/Voided by Accounting/);
  expect(posts[1]).toMatchObject({kind:'void',contentHash:'new-1',voids:'line-1',reason:'Issued in error'});
  expect(screen.queryByRole('button',{name:'Void'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Add credit'}));
  set('Amount ($)','5.10');
  expect(screen.getByText('Subtotal $100.00 → $105.10')).toBeInTheDocument();
});

test.each([['draft',['statements.view']],['released',['statements.review']]])('adjustments are read-only for %s without edit access',async(status,permissions)=>{
  const original = global.fetch.getMockImplementation();
  global.fetch.mockImplementation(async (url,options) => url.endsWith('/statements/draft') ? response({...document,status,review}) : original(url,options));
  render(<PermissionContext.Provider value={{role:'staff',permissions}}><StatementQueue division={division}/></PermissionContext.Provider>);
  fireEvent.click(await screen.findByRole('button',{name:'Open VDP'}));
  await screen.findByRole('article',{name:'Statement for Example Transit'});
  expect(screen.queryByRole('button',{name:'Add credit'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Add charge'})).not.toBeInTheDocument();
});

test.each(['provider','automatic'])('Finalized separates %s approvals and returns a corrected draft for review', async method => {
  const release = {id:'release',current:true,at:review.at,by:review.by,approval:{id:'approved',method,at:review.at}};
  rows[0] = {...readyRow,readyForPayment:true,review,status:'approved',release};
  rows.push({...readyRow,id:'pending',payee:{...payee,id:'other',name:'Pending Transit'},status:'released',
    release:{id:'pending',current:true,approval:null}});
  const original = global.fetch.getMockImplementation();
  let request;
  global.fetch.mockImplementation(async (url,options) => {
    if (url.endsWith('/statements/draft')) return response({...document,status:'released',release,review});
    if (url.endsWith('/statement-releases/release/reopen')) {
      request = JSON.parse(options.body);
      rows[0] = {...readyRow,id:'correction',release:{...release,current:false,recall:{...request,at:review.at,by:review.by}}};
      return response({draftId:'correction'});
    }
    if (url.endsWith('/statements/correction')) return response({...document,id:'correction',status:'draft'});
    return original(url,options);
  });
  render(<StatementQueue division={division}/>);
  await screen.findByText('Pending Transit');
  expect(screen.queryByText(payee.name)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Finalized'}));
  const list = within(await screen.findByRole('table',{name:'Finalized VDPs'}));
  expect(list.getByText('Ready for payment')).toBeInTheDocument();
  expect(list.getByText(method === 'provider' ? 'Provider approved' : 'Auto-approved')).toBeInTheDocument();
  expect(list.queryByText('Pending Transit')).not.toBeInTheDocument();
  expect(screen.queryByText(/Push selected/)).not.toBeInTheDocument();
  fireEvent.click(list.getByText('Open VDP'));
  fireEvent.click(await screen.findByRole('button',{name:'Reopen for correction'}));
  expect(screen.queryByText('Add charge')).not.toBeInTheDocument();
  expect(screen.getByText('Return to draft')).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Reason for reopening/),{target:{value:'Verify lease'}});
  fireEvent.click(screen.getByText('Return to draft'));
  await screen.findByText('Add charge');
  expect(request).toEqual({approvalId:'approved',reason:'Verify lease'});
  expect(screen.getByText('Mark reviewed')).toBeEnabled();
  expect(screen.queryByText('Push to provider')).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'VDPs'})).toHaveAttribute('aria-pressed','true');
});

test('ADA and GoLink share a cycle and search but opening a matching recipient uses the owning division', async () => {
  const ada = { id:'ada', code:'DIV_3', serviceType:'standard' };
  const go = { id:'go', code:'DIV_3GL', serviceType:'standard' };
  const switchService = jest.fn();
  const { rerender } = render(<StatementQueue division={ada} divisions={[ada,go]} onStatementService={switchService} />);
  const table = await screen.findByRole('table', { name:'VDP review queue' });
  const goRow = (await within(table).findByText('GoLink')).closest('tr');
  expect(within(table).getAllByText(payee.name)).toHaveLength(2);
  expect(within(goRow).queryByRole('checkbox')).toBeNull();
  fireEvent.click(within(goRow).getByRole('button',{ name:'Open VDP' }));
  expect(switchService).toHaveBeenCalledWith(go.id, expect.objectContaining({cycleId:cycle.id,payeeKey:'provider:provider'}));
  expect(global.fetch.mock.calls.some(([url])=>url.includes('/go/statement-queue?cycleId='+cycle.id))).toBe(true);
  rerender(<StatementQueue division={ada} divisions={[ada]} onStatementService={switchService} />);
  expect(within(table).queryByText('GoLink')).toBeNull();
  expect(within(table).getAllByText(payee.name)).toHaveLength(1);
});

test('single program access does not request the sibling service', async () => {
  const go = { id:'go', code:'DIV_3GL', serviceType:'standard' };
  render(<StatementQueue division={go} divisions={[go,{id:'uber',code:'DIV_3U',serviceType:'uber'}]} onStatementService={jest.fn()} />);
  await screen.findByText(payee.name);
  expect(global.fetch.mock.calls.every(([url])=>url.includes('/go/'))).toBe(true);
});

test('a missing DART cycle starts each permitted program once, even for the same recipient', async () => {
  const ada = {id:'ada',code:'DIV_3',serviceType:'standard'};
  const go = {id:'go',code:'DIV_3GL',serviceType:'standard'};
  const runs = [];
  global.fetch = jest.fn(async (url,options) => {
    if (url.includes('statement-options')) return response({cycles:[cycle],asOf:'2026-12-05'});
    if (url.includes('statement-queue')) return response({rows:[],run:null});
    if (url.endsWith('statement-runs')) {
      runs.push([url.split('/').at(-2),JSON.parse(options.body)]);
      return response({run:{id:'run',running:false,errors:[]}});
    }
    throw new Error('Unexpected path');
  });
  render(<StatementQueue division={ada} divisions={[ada,go]} onStatementService={jest.fn()} />);
  await waitFor(()=>expect(runs).toEqual(['ada','go'].map(id=>[id,{cycleId:cycle.id,refresh:false}])));
});

test('verified dual service groups a provider once while retaining both service rows and action scopes', async () => {
  const ada = { id: 'ada', code: 'DIV_3', serviceType: 'standard' };
  const go = { id: 'go', code: 'DIV_3GL', serviceType: 'standard' };
  const original = global.fetch, switchService = jest.fn();
  global.fetch = jest.fn((url, options) => url.endsWith('/statement-dart-providers')
    ? response({ providers: [payee.id] }) : original(url, options));
  render(<StatementQueue division={ada} divisions={[ada,go]} onStatementService={switchService} />);
  const table = await screen.findByRole('table', {name:'VDP review queue'});
  const goRow = (await within(table).findByText('GoLink')).closest('tr');
  expect(within(table).getAllByText(payee.name)).toHaveLength(1);
  expect(within(table).getByText(payee.name)).toHaveAttribute('rowspan','2');
  expect(within(table).getAllByRole('button', {name:'Open VDP'})).toHaveLength(2);
  fireEvent.click(within(goRow).getByRole('button', {name:'Open VDP'}));
  expect(switchService).toHaveBeenCalledWith(go.id, expect.objectContaining({cycleId: cycle.id, payeeKey: 'provider:provider'}));
});
