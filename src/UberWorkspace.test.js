import { fireEvent, render, screen, within } from '@testing-library/react';
import DivisionWorkspace from './DivisionWorkspace';

const division = { id: 'uber', code: 'DIV_14', name: 'Uber Division 14', serviceType: 'uber', timezone: 'America/Chicago' };
const period = { from: '2026-09-28', to: '2026-12-03' };
const summary = { completedTrips: 20, daysReported: 2, provisionalRecords: 1, uber: { totalSupplyHours: 12, onTripHours: 6, enrouteHours: 3, acceptanceRate: .95, cancellationRate: .03, vehicleUtilization: .75, records: 2, missingInputs: { acceptanceRate: 1 } } };
const provider = { id: 'provider', name: 'Uber Provider', operatorCount: 1, vehicleCount: 1, hasTripData: true, summary };
const operator = { id: 'operator', name: 'Uber Driver', providerId: provider.id, providerName: provider.name, hasTripData: true, summary };
const vehicle = { id: 'vehicle', name: 'UBER-101', plate: 'TEST101', hasTripData: true, providerId: provider.id, providerName: provider.name, connectionBasis: 'uber_reports', connections: [{ operatorId: operator.id, operatorName: operator.name, providerId: provider.id, providerName: provider.name, providerBasis: 'reported', firstReported: '2026-10-05', lastReported: '2026-11-30', daysReported: 15 }] };
beforeEach(() => { global.fetch = jest.fn(async (url) => ({ ok: true, status: 200, json: async () => url.includes('/operators/operator?') ? { period, operator, daily: [{ date: '2026-12-01', summary, routes: [], outcomes: [] }], events: [], sources: ['uber'], trips: { total: 0, rows: [] } }
  : url.includes('/providers/provider?') ? { period, provider, operators: [operator] }
    : url.includes('/calculation-engine') ? { schedules: [{ id: 'uber-standard', source: { url: '/source.pdf' }, uberStandards: [{ label: 'Weekly assessment window', requirement: 'Monday 06:00 through Friday 20:00', page: 13 }] }] }
      : { period, historyStartDate: period.from, asOf: period.to, providers: [provider], operators: [operator], vehicles: [vehicle] } })); });
afterEach(() => jest.restoreAllMocks());

test('Uber directory and operator profile use Uber metrics and daily activity, without paratransit metrics or events', async () => {
  render(<DivisionWorkspace division={division} onBack={jest.fn()} onSessionExpired={jest.fn()} />);
  await screen.findByRole('button', { name: 'Uber Provider' });
  expect(screen.getByRole('columnheader', { name: 'Online hours' })).toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: 'OTP' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('Incomplete Uber metric coverage')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Uber Provider' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Uber Driver' }));
  expect(await screen.findByRole('button', { name: 'Uber daily activity (1)' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByText('On-time performance')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Operational events/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Trip ledger/ })).not.toBeInTheDocument();
  expect(screen.getByText('En-route hours')).toBeInTheDocument();
  expect(within(screen.getByRole('table')).getByText('95.0%')).toBeInTheDocument();
  expect(screen.queryByText(/04:00 to 04:00/)).not.toBeInTheDocument();
});

test('Uber contract requirements are edited in Contracting while asset profiles remain reporting-only', async () => {
  const prior = global.fetch;
  global.fetch = jest.fn(async (url, options) => url.endsWith('/contracting') ? { ok: true, status: 200, json: async () => ({ payees: [{ ...provider, type: 'provider', key: 'provider:provider', hasOperations: true }] }) }
    : url.endsWith('/account') ? { ok: true, status: 200, json: async () => ({ identity: { providerNumber: '14001' }, account: null }) }
    : url.includes('/profiles/providers/provider/contracts') ? { ok: true, status: 200, json: async () => ({
    profile: provider, owner: { id: provider.id, key: 'provider:provider', type: 'provider', name: provider.name }, owners: [], status: { code: 'schedule_a_needed', attention: true, message: 'Schedule A data needed' },
    view: { today: '2026-12-04', on: '2026-12-04', schedules: [{ id: 'uber-standard', name: 'Uber standard', tuiMode: 'tui', agreementId: 'tui', paymentBasis: 'online hour', rules: { model: 'online hour', baseMiles: 5, flatMiles: 8 }, rates: [{ label: 'Online rate', role: 'core', amountCents: 2000, unit: 'online hour' }], notes: [], uberStandards: [{ label: 'Weekly assessment window', requirement: 'Monday 06:00 through Friday 20:00' }] }], agreements: [{ id: 'tui', name: 'TUI service agreement', tuiMode: 'tui', notes: [] }] }
  }) } : prior(url, options));
  render(<DivisionWorkspace division={division} onBack={jest.fn()} onSessionExpired={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Uber Provider' }));
  await screen.findByRole('heading', { name: 'Uber Provider' });
  expect(screen.queryByRole('region', { name: 'Profile contracts' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Contracting', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Profile setup', exact: true }));
  fireEvent.click(await screen.findByRole('button', { name: 'Uber Provider', exact: true }));
  const standards = await screen.findByLabelText('Weekly assessment window');
  expect(standards).toHaveValue('Monday 06:00 through Friday 20:00');
  expect(within(screen.getByRole('table', { name: 'Schedule A fields' })).getByText(/Uber online-hour estimate/)).toBeInTheDocument();
  expect(screen.queryByLabelText('Calculation method')).not.toBeInTheDocument();
  expect(screen.getByText('Schedule A data needed')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'View reporting', exact: true }));
  await screen.findByRole('heading', { name: 'Uber Provider' });
  expect(screen.queryByRole('region', { name: 'Profile contracts' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Provider portal access' })).not.toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Online hours' })).toBeInTheDocument();
});

test('Uber vehicles display automatic operator/provider connections and open the canonical operator profile', async () => {
  render(<DivisionWorkspace division={division} onBack={jest.fn()} onSessionExpired={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Uber Provider' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Provider vehicles (1)' }));
  expect(screen.getByText('Linked from Uber reports')).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Reported operators' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'UBER-101' }));
  expect(screen.getByRole('heading', { name: 'Reported operator and provider connections' })).toBeInTheDocument();
  expect(screen.getByText('15')).toBeInTheDocument();
  expect(screen.queryByText('Unassigned provider')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Uber Driver' }));
  expect(await screen.findByRole('button', { name: 'Uber daily activity (1)' })).toBeInTheDocument();
});

test('Uber adjustments distinguish report-period toll credits and Orion notes without inventing money', async () => {
  const previous = global.fetch;
  global.fetch = jest.fn(async (url, options) => url.includes('/adjustments?') ? { ok: true, status: 200, json: async () => ({ identityLinked: true, uberTollSourceAvailable: true,
    totals: [{ category: 'tolls', label: 'Tolls', count: 1, creditCount: 1, creditCents: 2530, deductionCount: 0, expenseCount: 0 }], review: { identity: 0, conflicts: 0, tolls: 0, amounts: 0, periods: 1 },
    rows: [{ id: 'refund', reference: 'Uber cycle 23', periodStart: '2026-10-05', periodEnd: '2026-10-18', date: '2026-10-18', category: 'tolls', source: 'Uber', type: 'Reported toll refund', amountCents: 2530, treatment: 'credit' }],
    orionRecords: [{ id: 'note', date: '2026-11-01', type: 'Performance note', description: 'Recorded operational note', hasAmounts: false, processed: null }] }) } : previous(url, options));
  render(<DivisionWorkspace division={division} onBack={jest.fn()} onSessionExpired={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Uber Provider' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Uber Driver' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Adjustments' }));
  expect(await screen.findByText('Uber cycle 23')).toBeInTheDocument();
  expect(screen.getByText('Oct 5, 2026 – Oct 18, 2026')).toBeInTheDocument();
  expect(screen.getByText(/never split or prorated/)).toBeInTheDocument();
  expect(screen.getByText('Orion performance records without amounts (1)')).toBeInTheDocument();
  expect(within(screen.getByRole('table')).getByText('credit')).toBeInTheDocument();
});
