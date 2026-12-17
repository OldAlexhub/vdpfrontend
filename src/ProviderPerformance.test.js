import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ProviderPerformance from './ProviderPerformance';
const report = { profile: 'division:provider', profiles: [{ key: 'division:provider', divisionName: 'Austin' }], period: { from: '2026-10-01', to: '2026-12-14' },
  division: { name: 'Austin', serviceType: 'standard' }, provider: { name: 'Transit', summary: { completedTrips: 72, revenueHours: 14, otpPct: .95 } }, operators: [] };
afterEach(() => jest.restoreAllMocks());
test('providers see performance without a released VDP and can narrow dates', async () => {
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => report }));
  render(<ProviderPerformance />);
  expect(await screen.findByText('95.0%')).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'System utilization hours' })).toBeInTheDocument();
  expect(global.fetch.mock.calls.every(([url]) => url.includes('/provider/performance'))).toBe(true);
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-16' } });
  fireEvent.click(screen.getByRole('button', { name: 'Show performance' }));
  await waitFor(() => expect(global.fetch.mock.calls.at(-1)[0]).toContain('from=2026-11-16'));
});
test('Uber performance shows driver measures and omits paratransit OTP', async () => {
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ ...report, division: { name: 'Uber', serviceType: 'uber' },
    provider: { name: 'Transit', summary: { uber: { totalSupplyHours: 50, acceptanceRate: .8 } } } }) }));
  render(<ProviderPerformance />);
  expect(await screen.findByText('80.0%')).toBeInTheDocument();
  expect(screen.queryByText('On-time performance')).not.toBeInTheDocument();
  expect(screen.queryByText('Late deploy')).not.toBeInTheDocument();
});

test('switching operator tabs separates pending profiles from partial and date-filtered performance', async () => {
  const operators = [
    { id: '1', name: 'Taylor', pending: false, summary: { completedTrips: 2, otpPct: null } },
    { id: '2', name: 'Casey', pending: false, summary: { daysReported: 0, completedTrips: null } },
    { id: '3', name: 'Morgan', pending: true, warehouseStatus: 'DOT SCREENING' },
    { id: '4', name: 'Devin', pending: true, warehouseStatus: 'ARCHIVED' },
    { id: '5', name: 'Lee', pending: true, warehouseStatus: null },
    { id: '6', name: 'Ali', pending: true, warehouseStatus: 'CONFLICT' },
  ];
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ ...report, operators }) }));
  render(<ProviderPerformance />);
  const active = await screen.findByRole('button', { name: 'Active 2', pressed: true });
  expect(screen.getByText('Taylor')).toBeInTheDocument();
  expect(screen.getByText('No activity in this period')).toBeInTheDocument();
  expect(screen.queryByText('Morgan')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Pending 4' }));
  const pending = within(screen.getByRole('table', { name: 'Pending operators' }));
  expect(pending.getByRole('columnheader', { name: 'Warehouse status' })).toBeInTheDocument();
  expect(pending.getByRole('row', { name: 'Morgan DOT SCREENING' })).toBeInTheDocument();
  expect(pending.getByRole('row', { name: 'Devin ARCHIVED' })).toBeInTheDocument();
  expect(pending.getByText('Status unavailable')).toBeInTheDocument();
  expect(pending.getByText('Conflicting statuses')).toBeInTheDocument();
  expect(screen.queryByText('Taylor')).not.toBeInTheDocument();
  expect(screen.getByText('95.0%')).toBeInTheDocument();
  fireEvent.click(active);
  expect(screen.queryByText('DOT SCREENING')).not.toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('a pending-only roster opens on Pending and switches back to Active after the first trip', async () => {
  const operator = { id: 'new', name: 'Jordan', pending: true, warehouseStatus: 'APPROVED FOR SERVICE' };
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ ...report, operators: [operator] }) }));
  render(<ProviderPerformance />);
  expect(await screen.findByRole('button', { name: 'Pending 1', pressed: true })).toBeInTheDocument();
  expect(screen.getByText('APPROVED FOR SERVICE')).toBeInTheDocument();
  global.fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ...report,
    operators: [{ ...operator, pending: false, summary: { completedTrips: 1 } }] }) });
  fireEvent.click(screen.getByRole('button', { name: 'Show performance' }));
  expect(await screen.findByRole('button', { name: 'Active 1', pressed: true })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Pending 0' }));
  expect(screen.getByText('No pending operators.')).toBeInTheDocument();
});
