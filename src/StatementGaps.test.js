import { render, screen, fireEvent, within } from '@testing-library/react';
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

test('weekly schedule keeps an operator on one row and places changed times under their exact date', () => {
  const row = { operatorId: 'operator', operatorName: 'Alex Operator', route: '301', startTime: '06:00', endTime: '18:00' };
  render(<StatementSchedule weekly={[{ operationsSchedule: { source: 'operations', rows: [
    { ...row, date: '2026-11-16' }, { ...row, date: '2026-11-17' }, { ...row, date: '2026-11-18', endTime: '17:00' },
  ] } }]} />);
  expect(screen.getByRole('heading', { name: 'Scheduled hours' })).toBeInTheDocument();
  expect(screen.getAllByRole('row')).toHaveLength(2);
  expect(screen.getByRole('columnheader', { name: /Mon.*Nov 16/ })).toBeInTheDocument();
  const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
  expect(cells[0]).toHaveTextContent('6 AM – 6 PM');
  expect(cells[2]).toHaveTextContent('6 AM – 5 PM');
  expect(screen.queryByRole('columnheader', { name: /source|review/i })).not.toBeInTheDocument();
});

test('week selection preserves route changes, split shifts, overnight times and unknown clocks without filling unscheduled days', () => {
  const row = { operatorId: 'operator', operatorName: 'Alex Operator', route: '301', startTime: '06:00', endTime: '11:00' };
  render(<StatementSchedule weekly={[{ operationsSchedule: { rows: [
    { ...row, date: '2026-11-16' }, { ...row, date: '2026-11-16' },
    { ...row, date: '2026-11-16', startTime: '13:00', endTime: '17:00' },
    { ...row, route: '309', date: '2026-11-17', startTime: '22:00', endTime: '06:00' },
  ] } }, { operationsSchedule: { rows: [{ ...row, route: '309', date: '2026-11-23', startTime: '8:00', endTime: null }] } }]} />);
  const first = screen.getByRole('table', { name: 'Scheduled hours, Nov 16 – Nov 22' });
  const operatorRows = within(first).getAllByRole('row');
  expect(operatorRows).toHaveLength(3);
  expect(within(operatorRows[1]).getAllByRole('cell')[0]).toHaveTextContent('6 AM – 11 AM1 PM – 5 PM');
  expect(within(operatorRows[1]).getByLabelText('No scheduled window')).toHaveTextContent('—');
  expect(within(operatorRows[2]).getByText('Next day')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Nov 23 – Nov 29' }));
  expect(screen.queryByRole('table', { name: 'Scheduled hours, Nov 16 – Nov 22' })).not.toBeInTheDocument();
  const next = screen.getByRole('table', { name: 'Scheduled hours, Nov 23 – Nov 29' });
  expect(within(next).getAllByRole('row')).toHaveLength(2);
  expect(within(next).getByRole('cell')).toHaveTextContent('8 AM – —');
  expect(screen.getByRole('button', { name: 'Nov 23 – Nov 29' })).toHaveAttribute('aria-pressed', 'true');
  expect(first).toBeInTheDocument(); // Both weeks remain available to the print layout.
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
