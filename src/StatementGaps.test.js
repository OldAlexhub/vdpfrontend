import { render, screen, fireEvent } from '@testing-library/react';
import StatementGaps from './StatementGaps';
import StatementSchedule from './StatementSchedule';

test('exact trip problems are searchable and open the dated operator activity', () => {
  const onResolve = jest.fn();
  const records = Array.from({ length: 30 }, (_, index) => ({ tripId: `trip-${index + 1}`, date: '2026-11-16', route: '301', operatorId: 'operator', operatorName: 'Alex Operator', providerName: 'Example Transit', reason: 'Mileage is not supplied for this completed trip.' }));
  render(<StatementGaps gaps={[{ code: 'trip_mileage', destination: 'assets', message: 'Mileage needs attention', action: 'Refresh the trip.', records }]} onResolve={onResolve} can={() => true} />);
  expect(screen.getByText('Trip trip-1')).toBeInTheDocument();
  expect(screen.queryByText('Trip trip-30')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'trip-30' } });
  expect(screen.getByText('Trip trip-30')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open operator activity' }));
  expect(onResolve).toHaveBeenCalledWith('assets', records[29]);
  expect(screen.queryByText('Reported data')).not.toBeInTheDocument();
});

test('schedule card groups matching windows and keeps changed dates and times separate', () => {
  const row = { operatorId: 'operator', operatorName: 'Alex Operator', route: '301', startTime: '06:00', endTime: '18:00' };
  render(<StatementSchedule weekly={[{ operationsSchedule: { source: 'operations', rows: [
    { ...row, date: '2026-11-16' }, { ...row, date: '2026-11-17' }, { ...row, date: '2026-11-18', endTime: '17:00' },
  ] } }]} />);
  expect(screen.getByRole('heading', { name: 'Scheduled hours' })).toBeInTheDocument();
  expect(screen.getAllByRole('row')).toHaveLength(3);
  expect(screen.getByText('Mon, Nov 16')).toBeInTheDocument();
  expect(screen.getByText('17:00')).toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: /source|review/i })).not.toBeInTheDocument();
});

test('transaction problems show their actual reference, amount and reason', () => {
  const onResolve = jest.fn();
  render(<StatementGaps onResolve={onResolve} can={() => true} gaps={[{ code: 'financial_review', destination: 'assets', records: [{ reference: '52012345', field: 'Toll transaction', date: '2026-10-16', operatorId: 'operator', operatorName: 'Lyman Glymph', amountCents: 224, treatment: 'expense', reason: 'Toll recorded outside the matched trip start and end times.' }] }]} />);
  expect(screen.getByText('52012345')).toBeInTheDocument();
  expect(screen.getByText('$2.24 expense')).toBeInTheDocument();
  expect(screen.getByText('Lyman Glymph')).toBeInTheDocument();
  expect(screen.getByText(/Toll recorded outside/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open operator adjustments' }));
  expect(onResolve).toHaveBeenCalledWith('assets', expect.objectContaining({ reference: '52012345', operatorId: 'operator', date: '2026-10-16' }));
});
