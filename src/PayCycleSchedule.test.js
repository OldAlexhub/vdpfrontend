import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import PayCycleSchedule from './PayCycleSchedule';
import { payScheduleFixture } from './testFixtures/paySchedule';

const response = (value, status = 200) => ({ ok: status < 400, status, json: async () => value });
beforeEach(() => { global.fetch = jest.fn().mockResolvedValue(response(payScheduleFixture())); });
afterEach(() => { jest.restoreAllMocks(); });

test('the shared schedule displays the four source columns and preserves cross-year dates', async () => {
  render(<PayCycleSchedule onSessionExpired={jest.fn()} headingLevel={1} />);
  const table = await screen.findByRole('table');
  expect(screen.getByRole('heading', { name: 'Vendor payment cycles', level: 1 })).toBeInTheDocument();
  expect(within(table).getAllByRole('columnheader').map(cell => cell.textContent)).toEqual(['Start of cycle', 'End of cycle', 'Closed for submission', 'VDP remittance (pay) date']);
  const firstRow = within(table).getAllByRole('row')[1];
  expect(within(firstRow).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['Dec 1, 2025Monday', 'Dec 14, 2025Sunday', 'Dec 29, 2025Monday', 'Jan 2, 2026Friday']);
  expect(within(table).getByText('Jan 29, 2027')).toBeInTheDocument();
  expect(screen.getByText(/without holiday adjustments/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '2026 source schedule' })).toHaveAttribute('href', '/document?source=%2Fstaff%2Fpay-cycles%2Fsource');
});

test('changing years generates that shared calendar without showing stale dates on failure', async () => {
  render(<PayCycleSchedule onSessionExpired={jest.fn()} />);
  await screen.findByRole('table');
  global.fetch.mockResolvedValueOnce(response({ message: 'Please try again shortly.' }, 503));
  fireEvent.change(screen.getByRole('combobox', { name: 'Year' }), { target: { value: '2027' } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Payment calendar unavailable');
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.queryByText('Dec 1, 2025')).not.toBeInTheDocument();
  global.fetch.mockResolvedValueOnce(response(payScheduleFixture(2027)));
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  const table = await screen.findByRole('table');
  expect(within(table).getByText('Jan 1, 2027')).toBeInTheDocument();
  expect(screen.getByText('Generated from the shared rule')).toBeInTheDocument();
  expect(global.fetch).toHaveBeenLastCalledWith('/api/staff/pay-cycles?year=2027', expect.any(Object));
});

test('calendar access expires with the staff session', async () => {
  const onSessionExpired = jest.fn();
  global.fetch.mockResolvedValueOnce(response({ message: 'Please sign in.' }, 401));
  render(<PayCycleSchedule onSessionExpired={onSessionExpired} />);
  await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
});
