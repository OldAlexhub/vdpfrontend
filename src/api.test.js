afterEach(() => { delete process.env.REACT_APP_API_URL; delete process.env.REACT_APP_API_BASE_URL; jest.resetModules(); jest.restoreAllMocks(); });

test.each(['https://backend.example.com', ' https://backend.example.com/ ', 'https://backend.example.com/api/'])('REACT_APP_API_URL %s supplies the API prefix exactly once', async value => {
  process.env.REACT_APP_API_URL = value;
  process.env.REACT_APP_API_BASE_URL = 'https://old-backend.example.com/api';
  jest.resetModules();
  const { api, apiUrl } = require('./api');
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ user: null }) });
  await api('/auth/session');
  expect(global.fetch).toHaveBeenCalledWith('https://backend.example.com/api/auth/session', expect.objectContaining({ credentials: 'include' }));
  expect(apiUrl('/contract-sign/fixture/documents/document/pdf?version=2')).toBe('https://backend.example.com/api/contract-sign/fixture/documents/document/pdf?version=2');
});

test('a separately hosted frontend includes credentials and uses the configured API for data and documents', async () => {
  process.env.REACT_APP_API_BASE_URL = 'https://backend.example.com/api/';
  jest.resetModules();
  const { api, apiUrl, apiCredentials } = require('./api');
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ user: null }) });
  await api('/auth/session');
  expect(global.fetch).toHaveBeenCalledWith('https://backend.example.com/api/auth/session', expect.objectContaining({ credentials: 'include' }));
  expect(apiUrl('/staff/pay-cycles/source')).toBe('https://backend.example.com/api/staff/pay-cycles/source');
  expect(apiCredentials).toBe('include');
});

test('local development retains the existing same-origin proxy', async () => {
  delete process.env.REACT_APP_API_BASE_URL; jest.resetModules();
  const { api, apiUrl } = require('./api');
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ user: null }) });
  await api('/auth/session');
  expect(global.fetch).toHaveBeenCalledWith('/api/auth/session', expect.objectContaining({ credentials: 'same-origin' }));
  expect(apiUrl('/staff/pay-cycles/source')).toBe('/api/staff/pay-cycles/source');
});

test.each([null, { id: 'another-account', role: 'provider' }, { id: 'expected', role: 'staff' }])('session confirmation rejects missing or different identities: %j', async user => {
  const { confirmSession } = require('./api');
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ user }) });
  await expect(confirmSession({ id: 'expected', role: 'provider' })).rejects.toMatchObject({ status: 401 });
});
