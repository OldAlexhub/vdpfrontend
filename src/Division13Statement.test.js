import { fireEvent, render, screen } from '@testing-library/react';
import StatementDocument from './StatementDocument';

const week = { from: '2026-11-16', to: '2026-11-22', contractedHours: 40, attainment: .9, tier: '90% TUI tier', summary: { completedTrips: 1 }, tui: { records: 1, hours: 36 }, calculation: { estimatedCoreCents: 1690, earnedIncentiveCents: 130 } };
const statement = { division: { code: 'DIV_13' }, provider: { name: 'Example Transit' }, cycle: { startDate: week.from, endDate: '2026-11-29' },
  terms: [{ from: week.from, through: week.to, schedule: { tui: { enabled: true, tiers: [{ minPercent: 90 }, { minPercent: 98 }] } } }],
  weekly: [week], operators: [{ id: 'operator', name: 'Alex', summary: { completedTrips: 1 }, tui: { hours: 36 }, calculation: week.calculation }], adjustments: [], financial: { status: 'available' },
  totals: { creditsCents: 0, deductionsCents: 0, leaseCents: 0, tollExpensesCents: 207 },
  calculation: { version: 14, status: 'ready', estimatedCoreCents: 1690, earnedIncentiveCents: 130, maximumTopUpCents: 260, incentiveComplete: true, knownSubtotalCents: 1820,
    lines: [{ date: week.from, operatorId: 'operator' }], gaps: [], tui: { rows: [{ operatorId: 'operator', date: week.from, hours: 36, route: '301' }] },
    tripDetailsComplete: true, tripDetails: [{ shortId: '12345', sourceId: 'private-full-database-identity', date: week.from, operatorId: 'operator', route: '301', miles: 3, band: '0-5 mi', tier: 90, coreCents: 1690, incentiveCents: 130 }] } };

test('report shows the next TUI threshold and incremental opportunity, never the full database ID', () => {
  render(<StatementDocument statement={statement} />);
  expect(screen.getByRole('heading', { name: 'Your TUI and earning opportunity' })).toBeInTheDocument();
  expect(screen.getByText(/3.2 more qualifying hours/)).toBeInTheDocument();
  expect(screen.getByText('$1.30')).toBeInTheDocument();
  expect(screen.queryByText('private-full-database-identity')).not.toBeInTheDocument();
  const detail = screen.getByText('Alex / Operator detail', { selector: 'summary' }).parentElement;
  expect(detail.open).toBe(false);
  fireEvent(window, new Event('beforeprint'));
  expect(detail.open).toBe(true);
  expect(screen.getByText('12345')).toBeInTheDocument();
  fireEvent(window, new Event('afterprint'));
  expect(detail.open).toBe(false);
});

test('incomplete hours do not promise an incentive or misstate the earned tier', () => {
  render(<StatementDocument statement={{ ...statement, weekly: [{ ...week, attainment: null }], calculation: { ...statement.calculation, incentiveComplete: false, earnedIncentiveCents: null } }} />);
  expect(screen.getByText(/TUI is pending until/)).toBeInTheDocument();
  expect(screen.queryByText(/would add/)).not.toBeInTheDocument();
});
