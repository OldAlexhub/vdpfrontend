import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DivisionWorkspace from './DivisionWorkspace';

const division = { id: 'division-a', code: 'DIV_A', name: 'Division A', serviceType: 'standard', timezone: 'America/New_York' };
const period = { from: '2026-10-01', to: '2026-12-03' };
const summary = { completedTrips: 100, otpPct: .99, lateToFirst: 2, lateDeploy: 1, closures: 0, daysReported: 3, otpMissingRecords: 0, missingTripRecords: 0, provisionalRecords: 0 };
const provider = { id: 'provider-a', name: 'Provider A', manager: 'Manager A', active: true, hasTripData: true, operatorCount: 1, vehicleCount: 1, summary };
const operator = { id: 'operator-a', name: 'Operator A', providerId: 'provider-a', providerName: 'Provider A', employeeId: 'EMP-1', active: true, hasTripData: true, summary };
const vehicle = { id: 'vehicle-a', name: 'Vehicle A', providerId: 'provider-a', providerName: 'Provider A', year: 2025, make: 'Ford', model: 'Transit', plate: 'TEST', vin: 'TEST-VIN', active: true, hasTripData: true };
const directory = { divisionId: division.id, period, historyStartDate: '2026-10-01', asOf: '2026-12-03', providers: [provider], operators: [operator], vehicles: [vehicle], refreshedAt: '2026-12-03T15:00:00Z' };
const operatorProfile = { operator, period, sources: ['vision'], trips: { total: 1, completed: 1, page: 1, pages: 1, rows: [{ id: 'trip-1', reference: 'TRIP-1', date: '2026-12-01', route: 'R1', source: 'vision', status: 'performed', timing: 'on_time', scheduledPickupAt: '2026-12-01T15:00:00Z', actualPickupAt: '2026-12-01T15:01:00Z' }] }, daily: [{ date: '2026-12-01', routes: ['R1'], outcomes: ['Operated'], summary }], events: [{ id: 'event-1', date: '2026-12-01', route: 'R1', label: 'Early Route Closure' }] };
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
beforeEach(() => {
  global.fetch = jest.fn(async (url) => {
    if (url.includes('/providers/provider-a')) return response({ provider, operators: [operator], period });
    if (url.includes('/operators/operator-a')) return response(operatorProfile);
    return response(directory);
  });
});
afterEach(() => jest.restoreAllMocks());
const mount = (props = {}) => render(<DivisionWorkspace division={division} onBack={jest.fn()} onSessionExpired={jest.fn()} {...props} />);

test('minute and focus refreshes never abort and restart a slow profile load', async () => {
  jest.useFakeTimers();
  let finish;
  global.fetch = jest.fn(async url => url.includes('/providers/provider-a') ? new Promise(resolve => { finish = () => resolve(response({ provider, operators: [operator], period })); }) : response(directory));
  mount(); fireEvent.click(await screen.findByRole('button', { name: 'Provider A' }));
  await waitFor(() => expect(finish).toBeDefined());
  const signal = global.fetch.mock.calls.find(([url]) => url.includes('/providers/provider-a'))[1].signal;
  try {
    act(() => { window.dispatchEvent(new Event('focus')); jest.advanceTimersByTime(60000); });
    expect(global.fetch.mock.calls.filter(([url]) => url.includes('/providers/provider-a'))).toHaveLength(1);
    expect(signal.aborted).toBe(false);
    await act(async () => { finish(); });
    expect(screen.getByRole('heading', { name: 'Provider A' })).toBeInTheDocument();
  } finally { jest.useRealTimers(); }
});

const adjustmentFixture = {
  period, identityLinked: true, sourceLatestAt: '2026-12-03T13:00:00Z', review: { identity: 1, conflicts: 0, tolls: 0, amounts: 0 },
  totals: [{ category: 'liquidated_damages', label: 'Liquidated damages', count: 2, creditCents: 2500, creditCount: 1, deductionCents: 5000, deductionCount: 1, expenseCents: 0, expenseCount: 0 },
    { category: 'tolls', label: 'Tolls', count: 1, creditCents: 0, creditCount: 0, deductionCents: 0, deductionCount: 0, expenseCents: 138, expenseCount: 1 }],
  rows: [{ id: 'ld-charge', reference: 'ORION-LD', source: 'Orion', date: '2026-11-01', category: 'liquidated_damages', type: 'Violations', description: 'Recorded LD assessment', treatment: 'deduction', amountCents: 5000, processed: null },
    { id: 'ld-credit', reference: 'ORION-REFUND', source: 'Orion', date: '2026-11-02', category: 'liquidated_damages', type: 'Reimbursement', description: 'LD adjustment credit', treatment: 'credit', amountCents: 2500, processed: null },
    { id: 'toll', reference: 'TOLL-REF', source: 'SunPass', date: '2026-11-02', category: 'tolls', type: 'Toll transaction', description: 'Toll plaza', treatment: 'expense', amountCents: 138, processed: null }],
};

test('operator adjustments load on demand, preserve credits versus deductions and filter the same dated ledger', async () => {
  const originalFetch = global.fetch;
  global.fetch = jest.fn((url, options) => url.includes('/adjustments?') ? Promise.resolve(response(adjustmentFixture)) : originalFetch(url, options));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Provider A' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Operator A' }));
  const button = await screen.findByRole('button', { name: 'Adjustments', exact: true });
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/adjustments'))).toBe(false);
  fireEvent.click(button);
  expect(await screen.findByRole('heading', { name: 'Credits, deductions & tolls' })).toBeInTheDocument();
  const table = within(screen.getByRole('table'));
  expect(table.getByText('ORION-LD')).toBeInTheDocument();
  expect(table.getByText('$50.00')).toBeInTheDocument();
  expect(table.getByText('deduction')).toBeInTheDocument();
  expect(table.getByText('credit')).toBeInTheDocument();
  expect(screen.getByText(/1 related source records need/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'tolls' } });
  expect(screen.queryByText('ORION-LD')).not.toBeInTheDocument();
  expect(screen.getByText('TOLL-REF')).toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/operators/operator-a/adjustments?from=2026-10-01&to=2026-12-03'))).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Trip ledger (1)' }));
  expect(screen.getByText('TRIP-1')).toBeInTheDocument();
});

test('financial source failures are explicit and leave trip views usable', async () => {
  const originalFetch = global.fetch;
  global.fetch = jest.fn((url, options) => url.includes('/adjustments?') ? Promise.resolve(response({ message: 'Financial source unavailable.' }, 503)) : originalFetch(url, options));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Provider A' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Operator A' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Adjustments', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Financial source unavailable.');
  expect(screen.queryByText('None reported')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Trip ledger (1)' }));
  expect(screen.getByText('TRIP-1')).toBeInTheDocument();
});

test('provider summaries drill into one operator ledger, with a return path and scoped requests', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Provider A' }));
  expect(await screen.findByRole('heading', { name: 'Provider A' })).toBeInTheDocument();
  expect(screen.getByText('Manager A')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Profile contracts' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Provider portal access' })).not.toBeInTheDocument();
  expect(screen.queryByText('TRIP-1')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Operator A' }));
  expect(await screen.findByRole('heading', { name: 'Operator A' })).toBeInTheDocument();
  expect(screen.getByText('TRIP-1')).toBeInTheDocument();
  expect(screen.getByText('99.0%')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Profile contracts' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Operational events (1)' }));
  expect(screen.getByText('Early Route Closure')).toBeInTheDocument();
  expect(screen.queryByText('TRIP-1')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Daily activity (1)' }));
  expect(screen.getByRole('table')).toHaveTextContent('Dec 1, 2026');
  fireEvent.click(screen.getByRole('button', { name: '← Back to provider' }));
  expect(await screen.findByRole('heading', { name: 'Provider A' })).toBeInTheDocument();
  expect(global.fetch.mock.calls.every(([url]) => url.startsWith('/api/staff/divisions/division-a/'))).toBe(true);
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/operators/operator-a?from=2026-10-01&to=2026-12-03'))).toBe(true);
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/contracts') || url.endsWith('/account'))).toBe(false);
  expect(global.fetch.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true);
});

test('vehicle information stays in the selected division and opens the same provider profile', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Provider A' }));
  expect(screen.queryByRole('button', { name: 'Vehicle A' })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Provider vehicles (1)' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Vehicle A' }));
  expect(screen.getByRole('heading', { name: 'Vehicle A' })).toBeInTheDocument();
  expect(screen.getByText('TEST-VIN')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Provider A' }));
  expect(await screen.findByRole('heading', { name: 'Provider A' })).toBeInTheDocument();
});

test('history dates come from the selected division and Full history restores the default', async () => {
  const uberHistory = { from: '2026-09-28', to: '2026-12-03' };
  global.fetch.mockResolvedValue(response({ ...directory, period: uberHistory, historyStartDate: uberHistory.from }));
  mount({ division: { ...division, serviceType: 'uber' } });
  await screen.findByRole('button', { name: 'Provider A' });
  expect(screen.getByLabelText('From')).toHaveValue('2026-09-28');
  expect(screen.getByLabelText('From')).toHaveAttribute('min', '2026-09-28');
  expect(screen.getByLabelText('Through')).toHaveValue('2026-12-03');
  expect(screen.getByText('Since Sep 28, 2026')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-10-15' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  await screen.findByText('Custom dates');
  fireEvent.click(screen.getByRole('button', { name: 'Full history' }));
  await waitFor(() => expect(screen.getByLabelText('From')).toHaveValue('2026-09-28'));
  expect(screen.getByText('Since Sep 28, 2026')).toBeInTheDocument();
});

test('Providers is the only asset directory; active/inactive filtering remains available within provider profiles', async () => {
  const inactiveProvider = { ...provider, id: 'provider-unused', name: 'Unused provider', hasTripData: false };
  const inactiveOperator = { ...operator, id: 'operator-unused', name: 'Unused operator', hasTripData: false };
  const inactiveVehicle = { ...vehicle, id: 'vehicle-unused', name: 'Unused vehicle', hasTripData: false };
  const historyDirectory = { ...directory, providers: [{ ...provider, active: false, summary: { ...summary, completedTrips: null } }, inactiveProvider], operators: [operator, inactiveOperator], vehicles: [vehicle, inactiveVehicle] };
  global.fetch.mockImplementation(async url => url.includes('/providers/provider-unused?') ? response({ provider: inactiveProvider, operators: [], period })
    : url.includes('/providers/provider-a?') ? response({ provider, operators: [operator, inactiveOperator], period }) : response(historyDirectory));
  mount();
  await screen.findByRole('button', { name: 'Provider A' });
  const navigation = within(screen.getByRole('navigation', { name: 'Asset types' }));
  expect(navigation.getAllByRole('button')).toHaveLength(1);
  expect(navigation.getByRole('button', { name: /Providers/ })).toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'operators activity' })).not.toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'vehicles activity' })).not.toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('group', { name: 'providers activity' })).getByRole('button', { name: /Inactive/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Unused provider' }));
  await screen.findByRole('heading', { name: 'Unused provider' });
  fireEvent.click(screen.getByRole('button', { name: /All providers/ }));
  expect(screen.getByRole('button', { name: 'Unused provider' })).toBeInTheDocument();
  expect(within(screen.getByRole('group', { name: 'providers activity' })).getByRole('button', { name: /Inactive/ })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(within(screen.getByRole('group', { name: 'providers activity' })).getByRole('button', { name: /Active/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Provider A' }));
  const operators = await screen.findByRole('group', { name: 'operators activity' });
  fireEvent.click(within(operators).getByRole('button', { name: /Inactive/ }));
  expect(screen.getByRole('button', { name: 'Unused operator' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Provider vehicles (2)' }));
  fireEvent.click(within(screen.getByRole('group', { name: 'vehicles activity' })).getByRole('button', { name: /Inactive/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Unused vehicle' }));
  expect(screen.getByRole('heading', { name: 'Unused vehicle' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Back to provider/ }));
  expect(await screen.findByRole('heading', { name: 'Provider A' })).toBeInTheDocument();
});

test('period controls apply to summary and detail, reject dates before the history start and hide stale data on period changes', async () => {
  mount();
  await screen.findByRole('button', { name: 'Provider A' });
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-01-01' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Apply' }).closest('form'));
  expect(screen.getByRole('alert')).toHaveTextContent('Oct 1, 2026');
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });
  expect(screen.getByLabelText('From')).toHaveValue('2026-12-01');
  expect(screen.getByLabelText('Through')).toHaveValue('2026-12-03');
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  await waitFor(() => expect(global.fetch.mock.calls.map(([url]) => url)).toContain('/api/staff/divisions/division-a/directory?from=2026-12-01&to=2026-12-03'));
  fireEvent.click(await screen.findByRole('button', { name: 'Provider A' }));
  await screen.findByRole('heading', { name: 'Provider A' });
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/providers/provider-a?from=2026-12-01&to=2026-12-03'))).toBe(true);
  global.fetch.mockImplementation(() => new Promise(() => {}));
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-02' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  expect(screen.queryByRole('heading', { name: 'Provider A' })).not.toBeInTheDocument();
});

test('unavailable data is distinct from an empty roster and an expired session returns to sign-in', async () => {
  const onSessionExpired = jest.fn();
  global.fetch.mockResolvedValueOnce(response({ message: 'Warehouse unavailable' }, 503));
  mount({ onSessionExpired });
  expect(await screen.findByRole('alert')).toHaveTextContent('Warehouse unavailable');
  expect(screen.queryByText('No providers reported for this division yet.')).not.toBeInTheDocument();
  global.fetch.mockResolvedValueOnce(response({ message: 'Sign in' }, 401));
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
});

test('Uber missing trips and OTP are shown as unavailable rather than fabricated zero performance', async () => {
  global.fetch.mockImplementation(async (url) => response(url.includes('/operators/') ? { ...operatorProfile, sources: ['uber'], operator: { ...operator, summary: { ...summary, otpPct: null, lateToFirst: null, lateDeploy: null, closures: null } }, trips: { rows: [], total: 0, completed: 0, page: 1, pages: 1 } } : url.includes('/providers/provider-a?') ? { provider, operators: [operator], period } : directory));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Provider A' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Operator A' }));
  expect(screen.queryByText(/Uber supplies daily totals/)).not.toBeInTheDocument();
  expect(await screen.findByText(/No trip-level records supplied/)).toBeInTheDocument();
  expect(screen.queryByText('0.0%')).not.toBeInTheDocument();
});
