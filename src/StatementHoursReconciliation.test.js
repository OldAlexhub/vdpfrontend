import { render, screen, within } from '@testing-library/react';
import StatementHoursReconciliation from './StatementHoursReconciliation';

const weekly = [{ from: '2026-11-23', contractedHours: 145.5, commitment: {
  amendment: { weeklyHours: 242.5, reason: 'Recorded run-cut amendment' },
  compassComparison: { status: 'different', hours: 250, differenceHours: -7.5, breakRule: { minutes: 45 } },
} }];

test('awaiting assignment is neutral and the applied target comes from Compass before holidays', () => {
  const week = { ...weekly[0], contractedHours: null, commitment: { ...weekly[0].commitment, signedSchedule: { weeklyHours: 275 },
    compassComparison: { status: 'awaiting_assignment', signedHours: 242.5, hours: null, differenceHours: null } } };
  const { rerender } = render(<StatementHoursReconciliation weekly={[week]} date={String} />);
  expect(screen.getByText('Awaiting Compass assignment')).toBeInTheDocument();
  expect(screen.queryByText('Cannot reconcile')).not.toBeInTheDocument();
  rerender(<StatementHoursReconciliation weekly={[{ ...week, contractedHours: 142.5, holiday: { originalHours: 237.5 },
    commitment: { ...week.commitment, compassComparison: { status: 'different', differenceBasis: 'signed',
      signedHours: 242.5, hours: 237.5, differenceHours: 5 } } }]} date={String} />);
  expect(screen.getByText('242.5')).toBeInTheDocument();
  expect(screen.getAllByText('237.5')).toHaveLength(2);
  expect(screen.getByText('+5')).toBeInTheDocument();
  expect(screen.getByText('Signed − Compass')).toBeInTheDocument();
  expect(screen.queryByText('Entered hours')).not.toBeInTheDocument();
  expect(screen.queryByText('275')).not.toBeInTheDocument();
});

test('the comparison shows the original amendment and Compass target before holiday reduction', () => {
  render(<StatementHoursReconciliation weekly={weekly} date={value => value} />);
  const row = within(screen.getByRole('table')).getAllByRole('row')[1];
  expect(within(row).getByText('250')).toBeInTheDocument();
  expect(within(row).getByText('45 min lunch per scheduled duty')).toBeInTheDocument();
  expect(within(row).getAllByText('242.5')).toHaveLength(2);
  expect(within(row).getAllByRole('cell')[0]).toHaveTextContent('242.5');
  expect(within(row).getByText('-7.5')).toBeInTheDocument();
  expect(within(row).queryByText('145.5')).not.toBeInTheDocument();
  expect(within(row).getByText('Recorded run-cut amendment')).toBeInTheDocument();
});

test('the signed difference stays visible when Monday hours are applied', () => {
  render(<StatementHoursReconciliation weekly={[{ from: '2026-12-14', contractedHours: 237.5, commitment: {
    source: 'compass_master', signedSchedule: { weeklyHours: 275, effectiveFrom: '2026-10-01' },
    compassComparison: { status: 'different', hours: 237.5, differenceHours: 37.5, differenceBasis: 'signed' },
  } }]} date={value => value} />);
  expect(screen.getAllByText('237.5')).toHaveLength(2);
  expect(screen.getByText('275')).toBeInTheDocument();
  expect(screen.getByText('+37.5')).toBeInTheDocument();
  expect(screen.getByText('Signed − Compass')).toBeInTheDocument();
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
