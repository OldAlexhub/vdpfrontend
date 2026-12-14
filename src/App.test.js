import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';

const staff = { id: 'test-staff', username: 'teststaff', displayName: 'Test Staff', role: 'staff' };
const jsonResponse = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

beforeEach(() => {
  global.fetch = jest.fn().mockImplementation(async (url) => jsonResponse(url === '/api/staff/divisions' ? { divisions: [], refreshedAt: new Date().toISOString() } : { user: null }));
});
afterEach(() => { jest.restoreAllMocks(); });

test('staff is selected initially and provider accounts use Orion usernames without anonymous preview', async () => {
  render(<App />);
  expect(await screen.findByRole('radio', { name: /Staff/ })).toBeChecked();
  fireEvent.click(screen.getByRole('radio', { name: /Provider/ }));
  expect(screen.getByText(/Use your Orion provider ID/)).toBeInTheDocument();
  expect(screen.getByRole('form', { name: 'Provider sign in' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Preview provider portal' })).not.toBeInTheDocument();
});

test('staff sign-in sends the chosen role and sign-out returns to the login page', async () => {
  render(<App />);
  await screen.findByLabelText('Username');
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'teststaff' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } });
  global.fetch.mockResolvedValueOnce(jsonResponse({ user: staff }));
  global.fetch.mockResolvedValueOnce(jsonResponse({ user: staff }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign in to staff portal' }));
  expect(await screen.findByRole('heading', { name: 'Choose your division.' })).toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ username: 'teststaff', password: 'test-password', role: 'staff' }),
  }));
  global.fetch.mockResolvedValueOnce(jsonResponse(null, 204));
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByRole('form', { name: 'Staff sign in' })).toBeInTheDocument();
  expect(global.fetch).toHaveBeenLastCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }));
});

test('provider login checks the saved session before opening the mandatory password form', async () => {
  const provider = { id: 'provider-user', username: '1032', displayName: 'Fixture Transit', role: 'provider', mustChangePassword: true };
  render(<App />);
  fireEvent.click(await screen.findByRole('radio', { name: /Provider/ }));
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: '1032' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'temporary-fixture-password' } });
  global.fetch.mockResolvedValueOnce(jsonResponse({ user: provider })).mockResolvedValueOnce(jsonResponse({ user: null }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign in to provider portal' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('We could not keep you signed in');
  expect(screen.getByRole('form', { name: 'Provider sign in' })).toBeInTheDocument();
  expect(screen.getByLabelText('Password')).toHaveValue('');
  expect(screen.queryByRole('heading', { name: 'Choose your password' })).not.toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([url]) => url === '/api/provider/profile')).toBe(false);
  global.fetch.mockResolvedValueOnce(jsonResponse({ user: provider })).mockResolvedValueOnce(jsonResponse({ user: provider }));
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'temporary-fixture-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in to provider portal' }));
  expect(await screen.findByRole('heading', { name: 'Choose your password' })).toBeInTheDocument();
});

test('an existing session restores the staff workspace', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse({ user: staff }));
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Choose your division.' })).toBeInTheDocument();
  await waitFor(() => expect(document.title).toBe('Divisions | Compass Finance'));
});

test('invalid credentials stay on the login form with a useful error', async () => {
  render(<App />);
  await screen.findByLabelText('Username');
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'teststaff' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } });
  global.fetch.mockResolvedValueOnce(jsonResponse({ message: 'The username or password is incorrect for this portal.' }, 401));
  fireEvent.click(screen.getByRole('button', { name: 'Sign in to staff portal' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The username or password is incorrect');
  expect(screen.getByRole('form', { name: 'Staff sign in' })).toBeInTheDocument();
});

test('switching portals clears and hides a previously revealed password', async () => {
  render(<App />);
  await screen.findByLabelText('Password');
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
  fireEvent.click(screen.getByRole('radio', { name: /Provider/ }));
  expect(screen.getByLabelText('Password')).toHaveValue('');
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
});

test('server connection failures leave the login form available', async () => {
  global.fetch.mockRejectedValueOnce(new Error('offline'));
  render(<App />);
  expect(await screen.findByRole('alert')).toHaveTextContent('We could not connect to Compass Finance');
  expect(screen.getByRole('form', { name: 'Staff sign in' })).toBeInTheDocument();
});
