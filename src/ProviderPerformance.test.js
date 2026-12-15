import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
