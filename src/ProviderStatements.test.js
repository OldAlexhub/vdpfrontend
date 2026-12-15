import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProviderStatements from './ProviderStatements';

const cycle = { id: 'VDP-2026-11-16', startDate: '2026-11-16', endDate: '2026-11-29', submissionCloseDate: '2026-12-14', remittanceDate: '2026-12-18' };
const provider = { id: 'provider', name: 'Example Transit' }, division = { id: 'division', code: 'DIV_13', name: 'Division 13', serviceType: 'standard' };
const release = { id: 'release', version: 1, provider, division, cycle, amountCents: 12000, approval: null, superseded: false };
const document = { id: 'statement', version: 1, status: 'released', provider, division, cycle, summary: { completedTrips: 3 },
  calculation: { status: 'ready', knownSubtotalCents: 12000, estimatedCoreCents: 12000, gaps: [] }, review: { amountCents: 12000 },
  totals: { creditsCents: 0, deductionsCents: 0, tollExpensesCents: 0, leaseCents: 0 }, financial: { status: 'available' }, weekly: [], operators: [], daily: [], adjustments: [], terms: [], pending: [], approval: null };
const response = body => ({ ok: true, status: 200, json: async () => body });
let approval, questions;
beforeEach(() => {
  approval = null; questions = [];
  global.fetch = jest.fn(async (url, options) => {
    if (url.endsWith('/approve')) { approval = { method: 'provider', at: '2026-12-05T12:00:00Z' }; return response(approval); }
    if (url.endsWith('/questions') && options.method === 'POST') { const input = JSON.parse(options.body); questions = [{ id: 'question', version: 1, ...input, providerName: provider.name, cycle, statementVersion: 1, updatedAt: '2026-12-05T12:00:00Z', status: 'awaiting_accounting', messages: [{ id: 'message', body: input.message, by: { name: provider.name, role: 'provider' }, at: '2026-12-05T12:00:00Z' }] }]; return response(questions[0]); }
    if (url.endsWith('/statement-questions')) return response({ questions });
    if (url.endsWith('/statements')) return response({ statements: [{ ...release, approval }] });
    if (url.endsWith('/statements/release')) return response({ ...document, approval });
    throw new Error('Unexpected provider fixture route ' + url);
  });
});
afterEach(() => jest.restoreAllMocks());

test('a pulled-back VDP closes when portal access refreshes', async () => {
  const original = global.fetch.getMockImplementation(); let recalled = false;
  global.fetch.mockImplementation(async (url, options) => recalled && url.endsWith('/statements') ? response({ statements: [] }) : original(url, options));
  render(<ProviderStatements />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open statement' }));
  await screen.findByRole('article', { name: 'Statement for Example Transit' });
  recalled = true; fireEvent(window, new Event('focus'));
  expect(await screen.findByText('Accounting pulled back this VDP.')).toBeInTheDocument();
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Approve VDP' })).not.toBeInTheDocument();
});

test('providers see released values, approve explicitly and ask a question tied to the statement aspect', async () => {
  render(<ProviderStatements />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open statement' }));
  await screen.findByRole('article', { name: 'Statement for Example Transit' });
  expect(screen.getByText('Released VDP amount').nextSibling).toHaveTextContent('$120.00');
  expect(screen.queryByText('Subtotal before gaps')).not.toBeInTheDocument();
  expect(screen.queryByText(/Calculation gaps/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Approve VDP' }));
  await screen.findByText('Approved by provider');
  expect(screen.queryByRole('button', { name: 'Approve VDP' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ask accounting a question' }));
  fireEvent.change(screen.getByLabelText('Statement aspect'), { target: { value: 'Leases' } });
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Weekly lease' } });
  fireEvent.change(screen.getByLabelText('Your question'), { target: { value: 'Which weeks were charged?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send question' }));
  await screen.findByRole('button', { name: /Weekly lease/ });
  const posted = global.fetch.mock.calls.find(([url]) => url.endsWith('/questions'));
  expect(JSON.parse(posted[1].body)).toEqual({ aspect: 'Leases', subject: 'Weekly lease', message: 'Which weeks were charged?' });
  expect(global.fetch.mock.calls.every(([url]) => !url.includes('/staff/'))).toBe(true);
});

test('automatic approval is shown from the server and does not close the questions channel', async () => {
  approval = { method: 'automatic', at: '2026-12-15T05:00:00Z' };
  render(<ProviderStatements />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open statement' }));
  await screen.findByText('Automatically approved');
  expect(screen.getByRole('button', { name: 'Ask accounting a question' })).toBeEnabled();
  expect(screen.getByText(/including when a question is open/)).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Approve VDP' })).not.toBeInTheDocument());
});
