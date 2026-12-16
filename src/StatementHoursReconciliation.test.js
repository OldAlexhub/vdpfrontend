import { render, screen, within } from '@testing-library/react';
import StatementHoursReconciliation from './StatementHoursReconciliation';

const weekly = [{ from: '2026-11-23', contractedHours: 145.5, commitment: {
  amendment: { weeklyHours: 242.5, reason: 'Recorded run-cut amendment' },
  compassComparison: { status: 'different', hours: 250, differenceHours: -7.5, breakRule: { minutes: 45 } },
} }];

test('the comparison shows the original amendment and Compass target before holiday reduction', () => {
  render(<StatementHoursReconciliation weekly={weekly} date={value => value} />);
  const row = within(screen.getByRole('table')).getAllByRole('row')[1];
  expect(within(row).getByText('250')).toBeInTheDocument();
  expect(within(row).getByText('45 min lunch per scheduled duty')).toBeInTheDocument();
  expect(within(row).getByText('242.5')).toBeInTheDocument();
  expect(within(row).getByText('-7.5')).toBeInTheDocument();
  expect(within(row).queryByText('145.5')).not.toBeInTheDocument();
  expect(within(row).getByText('Recorded run-cut amendment')).toBeInTheDocument();
});

test('unavailable history is explicit and matching targets need no discrepancy notice', () => {
  const { rerender } = render(<StatementHoursReconciliation weekly={[{ ...weekly[0], commitment: {
    ...weekly[0].commitment, compassComparison: { status: 'unavailable', hours: null, differenceHours: null },
  } }]} date={value => value} />);
  expect(screen.getByText('Cannot reconcile')).toBeInTheDocument();
  expect(screen.getByText('Unavailable')).toBeInTheDocument();
  rerender(<StatementHoursReconciliation weekly={[{ ...weekly[0], commitment: {
    ...weekly[0].commitment, compassComparison: { status: 'matching', hours: 242.5, differenceHours: 0 },
  } }]} date={value => value} />);
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
});
