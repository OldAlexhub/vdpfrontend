import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Settings from './Settings';
import AccountMenu from './AccountMenu';
import ProviderAccess from './ProviderAccess';
import Contracting from './Contracting';
import { PermissionContext } from './Permissions';
import App from './App';

const response = (value, status = 200) => ({ ok: status < 400, status, json: async () => value });
const admin = { id: 'admin', role: 'staff', username: 'admin', displayName: 'Administrator', permissions: ['users.manage', 'settings.manage'] };
afterEach(() => jest.restoreAllMocks());

test('clicking the account name exposes Settings and Escape closes the menu', () => {
  const onSettings = jest.fn(); render(<AccountMenu user={admin} onSettings={onSettings} />);
  const button = screen.getByRole('button', { name: /Administrator/ });
  fireEvent.click(button); fireEvent.click(screen.getByRole('menuitem', { name: 'Settings' }));
  expect(onSettings).toHaveBeenCalledTimes(1); expect(button).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(button); fireEvent.keyDown(button, { key: 'Escape' }); expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('staff creation submits selected permissions and division scope; video toggle preserves its URL and requirement', async () => {
  let settings = { version: 1, introVideo: { videoId: 'M7lc1UVf-VE', enabled: true, required: true } };
  global.fetch = jest.fn(async (url, options) => {
    if (url === '/api/staff/settings' && options.method === 'PUT') { settings = { ...JSON.parse(options.body), version: 2 }; return response(settings); }
    if (url === '/api/staff/settings') return response(settings);
    return response({ users: [], permissions: [], divisions: [{ id: 'division', name: 'Division 13' }] });
  });
  render(<Settings user={admin} onBack={jest.fn()} onUserUpdated={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Create staff user' }));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Alex Staff' } });
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'alexstaff' } });
  fireEvent.click(screen.getByLabelText('Edit Contracting'));
  expect(screen.getByLabelText('View Contracting')).toBeChecked();
  fireEvent.click(screen.getByLabelText('All divisions'));
  fireEvent.click(await screen.findByLabelText('Division 13'));
  fireEvent.click(screen.getByRole('button', { name: 'Save account' }));
  await screen.findByText(/Staff user alexstaff created/);
  const creation = global.fetch.mock.calls.find(([, options]) => options.method === 'POST');
  expect(JSON.parse(creation[1].body)).toMatchObject({ username: 'alexstaff', divisionIds: ['division'], permissions: expect.arrayContaining(['contracts.view', 'contracts.edit']) });
  fireEvent.click(screen.getByRole('button', { name: 'Signing video' }));
  const toggle = await screen.findByLabelText('Show video before signing'); fireEvent.click(toggle);
  expect(screen.getByLabelText('Require watching to the end')).toBeChecked();
  expect(screen.getByLabelText('YouTube video URL')).toHaveValue('https://www.youtube.com/watch?v=M7lc1UVf-VE');
  fireEvent.click(screen.getByRole('button', { name: 'Save video settings' }));
  await screen.findByText(/Video settings saved/);
  const save = global.fetch.mock.calls.find(([, options]) => options.method === 'PUT');
  expect(JSON.parse(save[1].body)).toMatchObject({ expectedVersion: 1, introVideo: { enabled: false, required: true, videoId: 'M7lc1UVf-VE' } });
});

test('Contracting profile setup creates provider access with the server-resolved Orion username', async () => {
  const identity = { orionId: 'internal-record-uuid', providerNumber: '1032' };
  const owner = { id: 'provider', key: 'provider:provider', name: 'Example Transit', type: 'provider', hasOperations: true };
  global.fetch = jest.fn(async (url, options) => {
    if (url.endsWith('/contracting')) return response({ payees: [owner] });
    if (url.includes('/contracts?')) return response({ owner, owners: [owner], view: { schedules: [], agreements: [], today: '2026-12-04', on: '2026-12-04' } });
    return response(options.method === 'POST' ? { created: true, account: { id: 'account', username: '1032', links: [{}], active: true, mustChangePassword: true } } : { identity, account: null });
  });
  render(<PermissionContext.Provider value={{ ...admin, permissions: [...admin.permissions, 'contracts.view'] }}><Contracting division={{ id: 'division', code: 'DIV_13' }} view="contracts" onSessionExpired={jest.fn()} /></PermissionContext.Provider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Example Transit', exact: true }));
  fireEvent.click(await screen.findByRole('button', { name: 'Create provider access' }));
  await screen.findByText(/Access created. Temporary password: 12345678/);
  expect(screen.getByText('1032')).toBeInTheDocument();
  expect(screen.queryByText('internal-record-uuid')).not.toBeInTheDocument();
  expect(global.fetch.mock.calls.find(([, options]) => options.method === 'POST')[1].body).toBe('{}');
});

test('editing an existing staff account saves division access and updates the table without another user-list request', async () => {
  const account = { id: 'staff', username: 'reviewer', displayName: 'Reviewer', role: 'staff', active: true, version: 2, permissions: ['assets.view'], divisionIds: ['one'] };
  global.fetch = jest.fn(async (url, options) => response(options.method === 'PATCH'
    ? { ...account, ...JSON.parse(options.body), version: 3 }
    : { users: [account], divisions: [{ id: 'one', name: 'Division 1' }, { id: 'two', name: 'Division 2' }] }));
  render(<Settings user={admin} onBack={jest.fn()} onUserUpdated={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit account' }));
  fireEvent.click(screen.getByLabelText('Division 2'));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Updated reviewer' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save account' }));
  expect(screen.getByRole('button', { name: /Saving account/ })).toBeDisabled();
  const row = await screen.findByRole('row', { name: /Updated reviewer/ });
  expect(within(row).getByText('2 division(s)')).toBeInTheDocument();
  expect(global.fetch.mock.calls.filter(([url, options]) => url === '/api/staff/users' && (!options.method || options.method === 'GET'))).toHaveLength(1);
  const save = global.fetch.mock.calls.find(([, options]) => options.method === 'PATCH');
  expect(JSON.parse(save[1].body)).toMatchObject({ divisionIds: ['one', 'two'], expectedVersion: 2 });
});

test('data sync shows the Eastern reconciliation schedule and starts a manual refresh without blocking settings', async () => {
  let running = false;
  global.fetch = jest.fn(async (url, options) => {
    if (url === '/api/staff/source-sync' && options.method === 'POST') { running = true; return response({ accepted: true }); }
    if (url === '/api/staff/source-sync') return response({ available: true, running, times: ['00:00','18:00'], timeZone: 'America/New_York', nextSyncAt: '2026-12-06T23:00:00Z', lastSuccessAt: '2026-12-06T17:00:00Z', changed: 2, newVersions: 3 });
    return response({ users: [], divisions: [] });
  });
  render(<Settings user={admin} onBack={jest.fn()} onUserUpdated={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Data sync' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Sync now' }));
  await waitFor(() => expect(global.fetch.mock.calls.some(([url, options]) => url === '/api/staff/source-sync' && options.method === 'POST')).toBe(true));
  expect(await screen.findByRole('button', { name: /Syncing/ })).toBeDisabled();
  expect(screen.getByText('Last successful sync')).toBeInTheDocument();
  expect(screen.getByText('6 p.m. and midnight (Eastern)')).toBeInTheDocument();
  expect(screen.getByText('Next reconciliation')).toBeInTheDocument();
});

test('switching divisions clears the previous Orion username while the selected division loads', async () => {
  let resolveNext;
  global.fetch = jest.fn(async url => url.includes('/division-two/') ? new Promise(resolve => { resolveNext = resolve; }) : response({ identity: { orionId: 'austin-id', providerNumber: '13002' }, account: null }));
  const view = divisionId => <PermissionContext.Provider value={admin}><ProviderAccess divisionId={divisionId} providerId="provider" /></PermissionContext.Provider>;
  const { rerender } = render(view('division-one'));
  await screen.findByText('13002');
  rerender(view('division-two'));
  expect(screen.queryByText('13002')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Create provider access' })).not.toBeInTheDocument();
  resolveNext(response({ identity: { orionId: 'pennsylvania-id', providerNumber: '12002' }, account: null }));
  expect(await screen.findByText('12002')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create provider access' })).toBeEnabled();
});

test('first-login password change prevents provider workspace reads until the password is replaced', async () => {
  const provider = { id: 'provider-user', role: 'provider', displayName: 'First Transit', username: '1032', permissions: [], mustChangePassword: true };
  let current = provider;
  global.fetch = jest.fn(async url => {
    if (url === '/api/auth/change-password') current = { ...provider, mustChangePassword: false };
    return response(url.startsWith('/api/auth/') ? { user: current } : { profiles: [] });
  });
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Choose your password' })).toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([url]) => url === '/api/provider/profile')).toBe(false);
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-private-password' } });
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'new-private-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
  expect(await screen.findByRole('heading', { name: 'Welcome, First Transit' })).toBeInTheDocument();
  await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url === '/api/provider/profile')).toBe(true));
  expect(screen.queryByText('Staff & provider access')).not.toBeInTheDocument();
});

test.each([false, true])('a missing session returns to provider sign-in and states whether the password was saved: %s', async saved => {
  const provider = { id: 'provider-user', role: 'provider', displayName: 'First Transit', username: '1032', mustChangePassword: true };
  let changing = false;
  global.fetch = jest.fn(async url => {
    if (url === '/api/auth/change-password') {
      changing = true;
      return saved ? response({ user: { ...provider, mustChangePassword: false } }) : response({ message: 'Please sign in.' }, 401);
    }
    return response({ user: changing ? null : provider });
  });
  render(<App />);
  await screen.findByRole('heading', { name: 'Choose your password' });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-private-password' } });
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'new-private-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
  expect(await screen.findByRole('form', { name: 'Provider sign in' })).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent(saved ? 'Your password was changed. Please sign in using your new password.' : 'Your session has ended. Your password was not changed.');
  expect(screen.getByLabelText('Password')).toHaveValue('');
  expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([url]) => url === '/api/provider/profile')).toBe(false);
});
