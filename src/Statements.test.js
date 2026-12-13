import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Statements from './Statements';
import StatementDocument from './StatementDocument';
import { STATEMENT_REFRESH_MS } from './useStatement';

const division = { id: 'division', code: 'DIV_13', name: 'Division 13', serviceType: 'standard' };
const provider = { id: 'provider', name: 'Example Transit', hasTripData: true };
const cycle = { id: 'VDP-2026-11-16', startDate: '2026-11-16', endDate: '2026-11-29', submissionCloseDate: '2026-12-14', remittanceDate: '2026-12-18' };
const summary = { completedTrips: 100, otpPct: .99, lateToFirst: 2, lateDeploy: 1, closures: 0 };
const preview = { division, provider, cycle, status: 'draft', contentHash: 'server-token', summary,
  totals: { grossCents: null, creditsCents: 10000, deductionsCents: 25000, tollExpensesCents: 7820, otherExpensesCents: 0, leaseCents: null, netCents: null },
  weekly: [{ from: cycle.startDate, summary }], operators: [{ id: 'operator', name: 'Alex Operator', summary }], daily: [{ date: cycle.startDate, summary }],
  adjustments: [{ id: 'bonus', date: cycle.startDate, operatorName: 'Alex Operator', treatment: 'credit', type: 'Bonus', amountCents: 10000, description: 'Training bonus' }],
  financial: { status: 'available' }, terms: [], pending: ['Service income awaits confirmed contract assignment.'] };
const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

test('dated operations schedule shows verified hours and a compact duty breakdown without a master-review warning', () => {
  const calculation = { estimatedCoreCents: 10000, knownSubtotalCents: 10000, gaps: [] };
  const statement = { ...preview, calculation, weekly: [{ ...preview.weekly[0], contractedHours: 40, reportedHours: 40, attainment: 1, indicative: false,
    calculation, tier: 'Not applicable', commitment: { source: 'operations', historical: true, basis: 'Dated operations scheduled revenue hours', rows: [
      { key: 'duty', date: cycle.startDate, route: '101', operatorName: 'Alex Operator', startTime: '08:00', endTime: '16:00', hours: 8, source: 'Published operations schedule' },
    ] } }] };
  render(<StatementDocument statement={statement} />);
  expect(screen.getAllByRole('columnheader', { name: 'Scheduled system utilization hours' }).length).toBeGreaterThan(0);
  expect(screen.getByText('100%', { exact: true })).toBeInTheDocument();
  expect(screen.queryByText('100%*', { exact: true })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Scheduled hours' })).toBeInTheDocument();
  expect(screen.queryByText('Published operations schedule')).not.toBeInTheDocument();
  expect(screen.queryByText(/historical coverage or change timing/)).not.toBeInTheDocument();
});
beforeEach(() => {
  sessionStorage.clear();
  global.fetch = jest.fn(async (url, options) => {
    if (url.includes('/statement-options')) return response({ providers: [provider], cycles: [cycle], schedules: [{ id: 'schedule', name: 'Provider Schedule A' }], asOf: '2026-12-03' });
    if (url.includes('/statements/preview?')) return response(preview);
    if (options.method === 'POST') return response({ ...preview, id: 'saved', version: 1 }, 201);
    if (url.endsWith('/statements/saved')) return response({ ...preview, id: 'saved', version: 1 });
    return response({ statements: [] });
  });
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

test('independent operator selection automatically requests and saves an individual statement', async () => {
  const payee = { type: 'operator', id: 'operator', key: 'operator:operator', name: 'Alex Operator', hasTripData: true, contractStatus: { attention: true } };
  const own = { ...preview, payee, provider: { id: payee.id, name: payee.name } };
  global.fetch = jest.fn(async (url, options) => {
    if (url.includes('/statement-options')) return response({ providers: [], payees: [payee], cycles: [cycle], schedules: [], asOf: '2026-12-04' });
    if (url.includes('/statements/preview?')) return response(own);
    if (options.method === 'POST') return response({ ...own, id: 'saved', version: 1 }, 201);
    return response({ statements: [] });
  });
  render(<Statements division={division} />);
  expect(await screen.findByRole('article', { name: 'Statement for Alex Operator' })).toBeInTheDocument();
  expect(screen.getByLabelText('Statement recipient')).toHaveValue(payee.key);
  expect(screen.getByText('Independent operator statement')).toBeInTheDocument();
  expect(global.fetch.mock.calls.find(([url])=>url.includes('/preview?'))[0]).toContain('payeeType=operator');
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(()=>expect(global.fetch.mock.calls.some(([,options])=>options.method==='POST')).toBe(true));
  expect(JSON.parse(global.fetch.mock.calls.find(([,options])=>options.method==='POST')[1].body)).toMatchObject({ providerId: payee.id, payeeType: 'operator', previewToken: preview.contentHash });
  await screen.findByRole('button', { name: 'Saved as v1' });
  fireEvent.click(screen.getByRole('button', { name: 'Recipient view' }));
  expect(screen.queryByLabelText('Statement recipient')).not.toBeInTheDocument();
});

test('preview, immutable save token, saved versions and provider view share the same document', async () => {
  render(<Statements division={division} />);
  await screen.findByRole('option', { name: provider.name });
  expect(screen.getByLabelText('Fallback engine')).toHaveValue('schedule');
  fireEvent.change(screen.getByLabelText('Provider'), { target: { value: provider.id } });
  fireEvent.change(screen.getByLabelText('Fallback engine'), { target: { value: 'schedule' } });
  const article = await screen.findByRole('article', { name: `Statement for ${provider.name}` });
  expect(within(article).getByText('Net payment').nextSibling).toHaveTextContent('Pending');
  expect(within(article).getByText('Reported credits').nextSibling).toHaveTextContent('$100.00');
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Draft v1 saved'));
  const post = global.fetch.mock.calls.find(([, options]) => options.method === 'POST');
  expect(JSON.parse(post[1].body)).toEqual({ providerId: provider.id, cycleId: cycle.id, scheduleId: 'schedule', previewToken: 'server-token' });
  expect(screen.getByRole('button', { name: 'Saved as v1' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Preview statement' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Provider view' }));
  expect(screen.queryByLabelText('Provider')).not.toBeInTheDocument();
  expect(document.body).toHaveClass('statement-provider-view');
  expect(screen.getByRole('article')).toBe(article);
  fireEvent.click(screen.getByRole('button', { name: 'Back to staff view' }));
  expect(document.body).not.toHaveClass('statement-provider-view');
  fireEvent.click(screen.getByText('Saved statements'));
  fireEvent.click(screen.getByRole('button', { name: /Example Transit.*Draft v1/ }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/statements/saved'), expect.anything()));
  await screen.findByText(/Saved draft.*Version 1/);
  expect(screen.queryByRole('button', { name: /Recalculate/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back to current statement' }));
  await screen.findByRole('button', { name: 'Saved as v1' });
  expect(global.fetch.mock.calls.filter(([url]) => url.includes('/statements/preview?'))).toHaveLength(2);
});

test('changed-source save conflict automatically updates the statement without retrying the save', async () => {
  render(<Statements division={division} />);
  await screen.findByRole('option', { name: provider.name });
  fireEvent.change(screen.getByLabelText('Provider'), { target: { value: provider.id } });
  await screen.findByRole('article');
  global.fetch.mockResolvedValueOnce(response({ message: 'Source activity or terms changed. Refresh the preview before saving.' }, 409));
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  expect(await screen.findByRole('status')).toHaveTextContent('updating automatically');
  await waitFor(() => expect(global.fetch.mock.calls.filter(([url]) => url.includes('/statements/preview?'))).toHaveLength(2));
  await screen.findByRole('article');
  expect(global.fetch.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1);
});

test('Uber statements show reported online hours and quality metrics without paratransit OTP', () => {
  const uberSummary = { completedTrips: 100, uber: { totalSupplyHours: 40, acceptanceRate: .98, cancellationRate: .02, vehicleUtilization: .7, missingInputs: { totalSupplyHours: 1 } } };
  render(<StatementDocument statement={{ ...preview, division: { ...division, serviceType: 'uber' }, summary: uberSummary, operators: [{ id: 'operator', name: 'Alex Operator', summary: uberSummary }], weekly: [{ from: cycle.startDate, summary: uberSummary }], daily: [] }} />);
  expect(screen.queryByText('OTP')).not.toBeInTheDocument();
  expect(screen.queryByText('Late to first')).not.toBeInTheDocument();
  expect(screen.getAllByText('Acceptance')).toHaveLength(2);
  expect(screen.getByText('Service date')).toBeInTheDocument();
  expect(screen.getByText('98%')).toBeInTheDocument();
  expect(screen.getByText('Partial coverage')).toBeInTheDocument();
});

test('saved statements stay available when current source options fail', async () => {
  global.fetch.mockImplementation(async (url) => url.includes('/statement-options') ? response({ message: 'Source unavailable' }, 503) : response({ statements: [{ ...preview, id: 'saved', version: 1 }] }));
  render(<Statements division={division} />);
  await screen.findByRole('alert');
  fireEvent.click(screen.getByText('Saved statements'));
  expect(screen.getByRole('button', { name: /Example Transit.*Draft v1/ })).toBeInTheDocument();
});

test('the latest cycle and first active provider calculate automatically, and switching selections discards late responses', async () => {
  const inactive = { ...provider, id: 'inactive', name: 'Inactive Provider', hasTripData: false };
  const second = { ...provider, id: 'second', name: 'Second Provider' };
  const earlier = { ...cycle, id: 'VDP-2026-11-02', startDate: '2026-11-02', endDate: '2026-11-15' };
  let finishFirst;
  global.fetch = jest.fn(async (url) => {
    if (url.includes('/statement-options')) return response({ providers: [inactive, provider, second], cycles: [earlier, cycle], schedules: [{ id: 'schedule', name: 'Provider Schedule A' }, { id: 'other', name: 'Another engine' }], asOf: '2026-12-04' });
    if (url.includes('/statements/preview?')) {
      const params = new URL(url, 'http://test').searchParams;
      if (params.get('providerId') === provider.id) return new Promise((resolve) => { finishFirst = () => resolve(response(preview)); });
      return response({ ...preview, provider: second, cycle: params.get('cycleId') === earlier.id ? earlier : cycle, contentHash: params.get('scheduleId') || 'automatic' });
    }
    return response({ statements: [] });
  });
  render(<Statements division={division} />);
  await waitFor(() => expect(finishFirst).toBeDefined());
  expect(screen.getByLabelText('Provider')).toHaveValue(provider.id);
  expect(screen.getByLabelText('Pay cycle')).toHaveValue(cycle.id);
  expect(screen.getByLabelText('Provider')).toBeEnabled();
  fireEvent.change(screen.getByLabelText('Provider'), { target: { value: second.id } });
  await screen.findByRole('article', { name: `Statement for ${second.name}` });
  await act(async () => finishFirst());
  expect(screen.queryByRole('article', { name: `Statement for ${provider.name}` })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Pay cycle'), { target: { value: earlier.id } });
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
  await screen.findByRole('article');
  fireEvent.change(screen.getByLabelText('Fallback engine'), { target: { value: 'other' } });
  await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url.includes(`cycleId=${earlier.id}&scheduleId=other`))).toBe(true));
  await screen.findByRole('article');
});

test('automatic updates preserve saved history, pause when hidden, and refresh when returning to the tab', async () => {
  jest.useFakeTimers();
  let visibility = 'visible', credits = 10000;
  jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  global.fetch = jest.fn(async (url, options) => {
    if (url.includes('/statement-options')) return response({ providers: [provider], cycles: [cycle], schedules: [], asOf: '2026-12-04' });
    if (url.includes('/statements/preview?')) return response({ ...preview, contentHash: String(credits), totals: { ...preview.totals, creditsCents: credits } });
    if (options.method === 'POST') return response({ ...preview, contentHash: String(credits), id: 'saved', version: 1 }, 201);
    if (url.endsWith('/statements/saved')) return response({ ...preview, id: 'saved', version: 1 });
    return response({ statements: [] });
  });
  render(<Statements division={division} />);
  await act(async () => {});
  await act(async () => jest.advanceTimersByTime(150));
  expect(screen.getByRole('article')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await act(async () => {});
  expect(screen.getByRole('button', { name: 'Saved as v1' })).toBeDisabled();
  credits = 20000;
  await act(async () => jest.advanceTimersByTime(STATEMENT_REFRESH_MS));
  expect(within(screen.getByRole('article')).getByText('Reported credits').nextSibling).toHaveTextContent('$200.00');
  expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  visibility = 'hidden';
  const requests = () => global.fetch.mock.calls.filter(([url]) => url.includes('/statements/preview?')).length;
  const count = requests();
  await act(async () => jest.advanceTimersByTime(STATEMENT_REFRESH_MS * 2));
  expect(requests()).toBe(count);
  visibility = 'visible'; credits = 30000;
  fireEvent(document, new Event('visibilitychange'));
  await act(async () => {});
  expect(requests()).toBe(count + 1);
  expect(within(screen.getByRole('article')).getByText('Reported credits').nextSibling).toHaveTextContent('$300.00');
  fireEvent.click(screen.getByText('Saved statements'));
  fireEvent.click(screen.getByRole('button', { name: /Example Transit.*Draft v1/ }));
  await act(async () => jest.advanceTimersByTime(150));
  expect(within(screen.getByRole('article')).getByText('Reported credits').nextSibling).toHaveTextContent('$100.00');
  await act(async () => jest.advanceTimersByTime(STATEMENT_REFRESH_MS * 2));
  expect(requests()).toBe(count + 1);
  expect(global.fetch.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1);
});

test('returning to Statements restores division-specific choices and fetches fresh results', async () => {
  const second = { ...provider, id: 'second', name: 'Second Provider' };
  global.fetch = jest.fn(async (url) => {
    if (url.includes('/statement-options')) return response({ providers: [provider, second], cycles: [cycle], schedules: [], asOf: '2026-12-04' });
    if (url.includes('/statements/preview?')) return response({ ...preview, provider: url.includes('providerId=second') ? second : provider });
    return response({ statements: [] });
  });
  const { unmount } = render(<Statements division={division} />);
  await screen.findByRole('article');
  fireEvent.change(screen.getByLabelText('Provider'), { target: { value: second.id } });
  await screen.findByRole('article', { name: `Statement for ${second.name}` });
  unmount();
  const next = render(<Statements division={division} />);
  await screen.findByRole('article', { name: `Statement for ${second.name}` });
  expect(screen.getByLabelText('Provider')).toHaveValue(second.id);
  expect(global.fetch.mock.calls.filter(([url]) => url.includes('/statements/preview?'))).toHaveLength(3);
  next.rerender(<Statements division={{ ...division, id: 'another-division' }} />);
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
  await screen.findByRole('article', { name: `Statement for ${provider.name}` });
  expect(screen.getByLabelText('Provider')).toHaveValue(provider.id);
});

test('refresh failures keep the last values, block stale saves, and recover automatically without overlapping requests', async () => {
  jest.useFakeTimers();
  let fail = false, finish, pending = false, calls = 0;
  const originalFetch = global.fetch;
  global.fetch = jest.fn(async (url, options) => {
    if (!url.includes('/statements/preview?')) return originalFetch(url, options);
    calls++;
    if (pending) return new Promise((resolve) => { finish = () => resolve(response(preview)); });
    return fail ? response({ message: 'Calculation source unavailable' }, 503) : response(preview);
  });
  render(<Statements division={division} />);
  await act(async () => {});
  await act(async () => jest.advanceTimersByTime(150));
  fail = true;
  await act(async () => jest.advanceTimersByTime(STATEMENT_REFRESH_MS));
  expect(screen.getByRole('alert')).toHaveTextContent('Showing the last calculated values');
  expect(screen.getByRole('article')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  fail = false; pending = true;
  await act(async () => jest.advanceTimersByTime(STATEMENT_REFRESH_MS));
  const before = calls;
  fireEvent(window, new Event('focus'));
  await act(async () => jest.advanceTimersByTime(STATEMENT_REFRESH_MS * 2));
  fireEvent(document, new Event('visibilitychange'));
  expect(calls).toBe(before);
  expect(screen.getByLabelText('Provider')).toBeEnabled();
  await act(async () => finish());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
});

test('empty reporting periods never request a calculation and saved versions remain readable during source outages', async () => {
  global.fetch = jest.fn(async (url) => {
    if (url.includes('/statement-options')) return response({ providers: [provider], cycles: [], schedules: [], asOf: '2026-12-04' });
    if (url.endsWith('/statements/saved')) return response({ ...preview, id: 'saved', version: 1 });
    return response({ statements: [{ ...preview, id: 'saved', version: 1 }] });
  });
  render(<Statements division={division} />);
  await screen.findByText(/No completed pay cycles/);
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/statements/preview?'))).toBe(false);
  fireEvent.click(screen.getByText('Saved statements'));
  fireEvent.click(screen.getByRole('button', { name: /Example Transit.*Draft v1/ }));
  await screen.findByRole('article');
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/statements/preview?'))).toBe(false);
});

test('calculated drafts show supported amounts and explicit gaps while keeping earnings and leases separate', () => {
  const calculation = { estimatedCoreCents: 169000, knownSubtotalCents: 154000, maximumTopUpCents: 26000, fuelPotentialCents: null,
    earnings: { totals: [{ currency: 'Unreported', fareCents: 10000, tipCents: 1000, otherCents: 0 }] },
    gaps: [{ code: 'mileage', message: 'Trip mileage is missing.', action: 'Reconcile completed trip mileage.', count: 100 }] };
  const { rerender } = render(<StatementDocument statement={{ ...preview, calculation, leaseFrequency: 'weekly',
    weekly: [{ ...preview.weekly[0], reportedHours: 80, contractedHours: 100, attainment: .8, indicative: true, tier: 'Eligibility review', calculation, commitment: { basis: 'Dated master commitment' } }],
    leaseReferences: [{ vehicleId: 'vehicle', vehicleName: '12345', amountCents: 26000, frequency: 'weekly' }] }} />);
  const document = screen.getByRole('article');
  expect(document.querySelector('.statement-money-grid')).toHaveTextContent('$1,690.00');
  expect(within(document).getByText('Subtotal before gaps').nextSibling).toHaveTextContent('$1,540.00');
  expect(screen.getByRole('heading', { name: 'Items to resolve' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Download Excel' })).toBeEnabled();
  expect(screen.queryByText('Reconcile completed trip mileage.')).not.toBeInTheDocument();
  expect(screen.getByText('80%')).toBeInTheDocument();
  expect(screen.getByText('Unreported')).toBeInTheDocument();
  expect(screen.getByText('Reference only; not deducted')).toBeInTheDocument();
  expect(screen.getByText('Weekly')).toBeInTheDocument();
  expect(screen.queryByText(/full two-week cycle incurs two weekly charges/)).not.toBeInTheDocument();
  expect(screen.queryByText('Net payment')).not.toBeInTheDocument();
  rerender(<StatementDocument statement={{ ...preview, leaseReferences: [{ vehicleId: 'vehicle', vehicleName: '12345', amountCents: 26000 }] }} />);
  expect(screen.getByText('Not recorded in this version')).toBeInTheDocument();
  expect(screen.queryByText('Weekly')).not.toBeInTheDocument();
});

test('TUI shows time inside the scheduled window and staff can review warehouse attendance', () => {
  const tui = { hours: 8, outsideHours: 1, missingRecords: 0, complete: true, rows: [{ factId: 'duty', operatorName: 'Alex Operator', date: cycle.startDate,
    scheduledStartTime: '08:00', scheduledEndTime: '16:00', actualStartAt: '2026-11-16T13:30:00Z', actualEndAt: '2026-11-16T22:30:00Z', timezone: 'America/Chicago', status: 'complete', hours: 8, outsideHours: 1 }] };
  const calculation = { tui, estimatedCoreCents: 21760, knownSubtotalCents: 6760, gaps: [] };
  const statement = { ...preview, calculation,
    weekly: [{ ...preview.weekly[0], tui, reportedHours: 9, contractedHours: 8, attainment: 1, tier: 'Eligibility review', calculation }],
    operators: [{ ...preview.operators[0], tui, calculation }], daily: [{ ...preview.daily[0], tui, calculation }] };
  const { rerender } = render(<StatementDocument statement={statement} />);
  expect(screen.getByText('TUI attainment')).toBeInTheDocument();
  expect(screen.queryByText('Reported attainment')).not.toBeInTheDocument();
  expect(screen.getByText('100%')).toBeInTheDocument();
  expect(screen.queryByText(/Early login, late logout, reported breaks/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Service hours'));
  expect(screen.getByText('08:00 to 16:00')).toBeInTheDocument();
  expect(screen.getByText(/07:30 AM.*04:30 PM/)).toBeInTheDocument();
  rerender(<StatementDocument statement={statement} showReview={false} />);
  expect(screen.queryByText('Service hours')).not.toBeInTheDocument();
  expect(screen.getByText('TUI attainment')).toBeInTheDocument();
});


test('lease deductions show the source weekly amounts and preserve legacy saved references', () => {
  const lease = { complete: true, amountCents: 260000, rows: [
    { from: '2026-11-16', through: '2026-11-22', weeklyAmountCents: 130000, amountCents: 130000, status: 'deducted', source: 'Orion provider lease', leaseStart: '2026-10-01' },
    { from: '2026-11-23', through: '2026-11-29', weeklyAmountCents: 130000, amountCents: 130000, status: 'deducted', source: 'Orion provider lease', leaseStart: '2026-10-01' },
  ] };
  const calculation = { estimatedCoreCents: 500000, knownSubtotalCents: 225000, lease, gaps: [] };
  const { rerender } = render(<StatementDocument statement={{ ...preview, calculation, totals: { ...preview.totals, leaseCents: 260000 }, leaseReferences: [{ vehicleId: 'vehicle', amountCents: 26000 }] }} />);
  expect(screen.getByRole('heading', { name: 'Lease deductions' })).toBeInTheDocument();
  expect(screen.queryByText('Orion provider lease')).not.toBeInTheDocument();
  expect(screen.getAllByText('$1,300.00')).toHaveLength(4);
  expect(screen.queryByText('Reference only; not deducted')).not.toBeInTheDocument();
  expect(screen.getByText('$2,600.00')).toBeInTheDocument();
  expect(screen.queryByText(/vehicle counts do not multiply them/)).not.toBeInTheDocument();
  rerender(<StatementDocument statement={{ ...preview, calculation: { ...calculation, lease: { ...lease, complete: false, rows: [{ from: '2026-11-16', through: '2026-11-22', status: 'pending', reason: 'The lease starts within this week.' }, lease.rows[1]] } } }} />);
  expect(screen.getByText('The lease starts within this week.')).toBeInTheDocument();
  expect(screen.queryByText(/Only supported charges are deducted/)).not.toBeInTheDocument();
});

test('contract core targets and route windows are distinct from the operating revenue schedule', () => {
  const tui = { hours: 52, outsideHours: 1, missingRecords: 0, complete: true, rows: [] };
  const calculation = { version: 5, tui, estimatedCoreCents: 10000, knownSubtotalCents: 10000, gaps: [] };
  const terms = [{ key: 'contract', from: cycle.startDate, through: cycle.endDate,
    schedule: { id: 'schedule', name: 'Schedule A', rates: [], notes: [], contractCore: { weeklyHours: 57.5, timezone: 'America/Chicago', routes: [{ route: '308', days: ['MON', 'TUE'], start: '06:00', end: '18:00' }] } },
    agreement: { name: 'Service agreement', notes: [] } }];
  render(<StatementDocument statement={{ ...preview, terms, calculation, weekly: [{ ...preview.weekly[0], tui, contractedHours: 57.5, attainment: 52 / 57.5, tier: 'Eligibility review', calculation,
    commitment: { source: 'contract', historical: true, basis: 'Contracted core hours' }, operationsSchedule: { source: 'operations', hours: 51.75, historical: true, rows: [] } }] }} />);
  expect(screen.getByRole('columnheader', { name: 'Contracted core hours' })).toBeInTheDocument();
  expect(screen.getByText('90.43%')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Contracted route windows' })).not.toBeInTheDocument();
  expect(screen.queryByText('308')).not.toBeInTheDocument();
  expect(screen.getByText('57.5')).toBeInTheDocument();
  expect(screen.queryByText(/Revenue-hour factors and missed work do not reduce/)).not.toBeInTheDocument();
});


test('partial TUI keeps the available percentage and distinguishes pending incentives from confirmed zero', () => {
  const calculation = { tui: { hours: 40, rows: [] }, earnedIncentiveCents: 0, incentiveComplete: false, estimatedCoreCents: 10000, knownSubtotalCents: 10000, gaps: [] };
  const statement = { ...preview, calculation, weekly: [{ ...preview.weekly[0], tui: { hours: 40, records: 5, missingRecords: 1 }, contractedHours: 50, attainment: null, availableTuiAttainment: .8, tier: 'Eligibility review', calculation }] };
  const { rerender } = render(<StatementDocument statement={statement} />);
  expect(screen.getByText('80%')).toBeInTheDocument();
  expect(screen.getByText('Partial - eligibility pending')).toBeInTheDocument();
  expect(screen.getByText('4 / 5 duties available')).toBeInTheDocument();
  expect(screen.getByText('TUI incentive').parentElement).toHaveTextContent('Pending');
  expect(screen.queryByText('Schedule A & service agreement')).not.toBeInTheDocument();
  expect(screen.queryByText('Calculated from reported information')).not.toBeInTheDocument();
  rerender(<StatementDocument statement={{ ...statement, calculation: { ...calculation, incentiveComplete: true } }} />);
  expect(screen.getByText('TUI incentive').parentElement).toHaveTextContent('$0.00');
});
