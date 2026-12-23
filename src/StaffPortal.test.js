import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import StaffPortal from './StaffPortal';

const staff = { username: 'teststaff', displayName: 'Test Staff', role: 'staff' };
const divisions = [
  { id: 'two', code: 'DIV_2', name: 'Division 2 - North', serviceType: 'uber', timezone: 'America/Chicago', active: true },
  { id: 'ten', code: 'DIV_10', name: 'Division 10 - West', serviceType: 'standard', timezone: 'America/Los_Angeles', active: false },
];
const response = (items = divisions, status = 200) => ({ ok: status < 400, status, json: async () => status < 400 ? { divisions: items, refreshedAt: new Date().toISOString() } : { message: 'Directory unavailable' } });

beforeEach(() => {
  global.fetch = jest.fn().mockImplementation(async () => response());
  window.scrollTo = jest.fn();
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });
const mount = (props = {}) => render(<StaffPortal user={staff} onLogout={jest.fn()} onSessionExpired={jest.fn()} {...props} />);

test('the landing page lists permitted divisions, searches and opens a workspace on demand', async () => {
  mount();
  await screen.findByRole('button', { name: 'Open Division 2 - North' });
  expect(screen.getByRole('button', { name: 'Open Division 10 - West' })).toHaveTextContent('Inactive');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search divisions' }), { target: { value: 'DIV_10' } });
  expect(screen.queryByRole('button', { name: 'Open Division 2 - North' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Open Division 10 - West' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(screen.getByRole('button', { name: 'Open Division 10 - West' })).toBeInTheDocument();
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open Division 2 - North' }));
  expect(await screen.findByRole('heading', { name: 'Division 2 - North' })).toBeInTheDocument();
  expect(document.title).toBe('Division 2 - North | Compass Finance');
  fireEvent.click(screen.getByRole('button', { name: 'All divisions' }));
  expect(screen.getByRole('heading', { name: 'Choose your division.' })).toBeInTheDocument();
});

test('new divisions appear on the 30-second refresh without reloading', async () => {
  jest.useFakeTimers();
  const { unmount } = mount();
  await screen.findByRole('button', { name: 'Open Division 2 - North' });
  global.fetch.mockResolvedValueOnce(response([...divisions, { ...divisions[0], id: 'new', code: 'DIV_20', name: 'Division 20 - New' }]));
  await act(async () => { jest.advanceTimersByTime(30000); });
  expect(await screen.findByRole('button', { name: 'Open Division 20 - New' })).toBeInTheDocument();
  expect(screen.getByText('Showing 3 of 3 divisions')).toBeInTheDocument();
  unmount();
  expect(jest.getTimerCount()).toBe(0);
});

test('failed updates preserve the last list and refresh recovers', async () => {
  mount();
  await screen.findByRole('button', { name: 'Open Division 2 - North' });
  global.fetch.mockResolvedValueOnce(response([], 503));
  fireEvent.click(screen.getByRole('button', { name: 'Refresh divisions' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Showing the last loaded list');
  expect(screen.getByRole('button', { name: 'Open Division 2 - North' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
});

test('initial errors show retry and do not pretend that the directory is empty', async () => {
  global.fetch.mockResolvedValueOnce(response([], 503));
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('The division directory is unavailable');
  expect(screen.queryByText('No divisions reported yet')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('button', { name: 'Open Division 2 - North' })).toBeInTheDocument();
});

test('a truly empty directory and a search with no matches have different messages', async () => {
  global.fetch.mockResolvedValueOnce(response([]));
  mount();
  expect(await screen.findByText('No divisions reported yet')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh divisions' }));
  await screen.findByRole('button', { name: 'Open Division 2 - North' });
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'unreported division' } });
  expect(screen.getByText('No matching divisions')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getByRole('button', { name: 'Open Division 2 - North' })).toBeInTheDocument();
});

test('returning to the page refreshes records, and a removed selected division returns to the directory', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Open Division 2 - North' }));
  global.fetch.mockResolvedValueOnce(response([divisions[1]]));
  fireEvent.focus(window);
  expect(await screen.findByRole('heading', { name: 'Choose your division.' })).toBeInTheDocument();
  expect(await screen.findByText(/That division is no longer in the directory/)).toBeInTheDocument();
});

test('an expired session returns control to the login flow', async () => {
  const onSessionExpired = jest.fn();
  global.fetch.mockResolvedValueOnce(response([], 401));
  mount({ onSessionExpired });
  await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
});

test('Assets is the parent section and the payment schedule is absent from navigation', async () => {
  mount();
  await screen.findByRole('button', { name: 'Open Division 2 - North' });
  expect(screen.queryByRole('button', { name: 'Payment schedule' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open Division 2 - North' }));
  expect(within(screen.getByRole('navigation', { name: 'Division sections' })).getByRole('button', { name: 'Assets' })).toHaveAttribute('aria-pressed', 'true');
  const types = within(screen.getByRole('navigation', { name: 'Asset types' }));
  expect(types.getByRole('button', { name: 'Providers' })).toBeInTheDocument();
  expect(types.queryByRole('button', { name: 'Operators' })).not.toBeInTheDocument();
  expect(types.queryByRole('button', { name: 'Vehicles' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Payment schedule' })).not.toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([url]) => url.startsWith('/api/staff/pay-cycles'))).toBe(false);
  await screen.findByRole('group', { name: 'providers activity' });
});

const ada = { ...divisions[1], id: 'ada', code: 'DIV_3', name: 'Division 3 - ADA', active: true };
const go = { ...ada, id: 'go', code: 'DIV_3GL', name: 'Division 3 - GoLink' };

test('one searchable DART card opens the shared VDP queue and preserves the program on Assets', async () => {
  const cycle = { id: 'VDP-2026-11-16', startDate:'2026-11-16', endDate:'2026-11-29' };
  global.fetch = jest.fn(async url => {
    if (url.endsWith('/staff/divisions')) return response([go, ada, divisions[1]]);
    return { ok: true, status: 200, json: async () =>
      url.includes('/statement-options') ? { cycles: [cycle], asOf: '2026-12-22' } :
      url.includes('/statement-queue') ? { rows: [], run: { running: false, errors: [] } } : { providers: [] } };
  });
  mount();
  const label = 'Open Division 3 - ADA & GoLink';
  await screen.findByRole('button', { name: label });
  expect(screen.getByText('Showing 2 of 2 divisions')).toBeInTheDocument();
  for (const value of ['ADA', 'GoLink', 'DIV_3GL']) {
    fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
    expect(screen.getByText('Showing 1 of 2 divisions')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole('button', { name: label }));
  await screen.findByRole('table', { name: 'VDP review queue' });
  await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url.includes('/go/statement-queue?'))).toBe(true));
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/ada/statement-queue?'))).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Assets' }));
  fireEvent.click(screen.getByRole('button', { name: 'GoLink' }));
  await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url.includes('/go/directory?'))).toBe(true));
  expect(screen.getByRole('button', { name: 'GoLink' })).toHaveAttribute('aria-pressed', 'true');
  expect(document.title).toBe('Division 3 - ADA & GoLink | Compass Finance');
});

test('a GoLink-only staff member gets only their own program', async () => {
  global.fetch.mockResolvedValueOnce(response([go]));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Open Division 3 - GoLink' }));
  await screen.findByRole('heading', { name: go.name });
  expect(screen.queryByRole('group', { name: 'Division 3 service' })).toBeNull();
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/ada/') || url.includes('dart-providers'))).toBe(false);
});
