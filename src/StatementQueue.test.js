import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import StatementQueue from './StatementQueue';
import { PermissionContext } from './Permissions';

const division = { id: 'division', code: 'DIV_13', name: 'Division 13', serviceType: 'standard' };
const cycle = { id: 'VDP-2026-11-16', startDate: '2026-11-16', endDate: '2026-11-29', submissionCloseDate: '2026-12-14', remittanceDate: '2026-12-18' };
const payee = { id: 'provider', type: 'provider', name: 'Example Transit' };
const summary = { completedTrips: 3, daysReported: 1 };
const document = { id: 'draft', version: 1, division, cycle, provider: payee, payee, summary, contentHash: 'hash', createdAt: '2026-12-05T12:00:00Z',
  calculation: { status: 'ready', knownSubtotalCents: 10000, estimatedCoreCents: 10000, gaps: [] }, totals: { creditsCents: 0, deductionsCents: 0, tollExpensesCents: 0, leaseCents: 0 },
  financial: { status: 'available' }, weekly: [], operators: [], daily: [], adjustments: [], terms: [], pending: [] };
const readyRow = { id: document.id, version: 1, contentHash: 'hash', payee, cycle, readiness: { ready: true, amountCents: 10000, gaps: [] }, status: 'ready', portalAvailable: true, questionCount: 0 };
const review = { id: 'review', by: { name: 'Accounting' }, amountCents: 10000, at: '2026-12-05T12:00:00Z' };
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const clone = value => JSON.parse(JSON.stringify(value));
let rows;
beforeEach(() => {
  sessionStorage.clear(); rows = [clone(readyRow)];
  global.fetch = jest.fn(async (url, options) => {
    if (url.includes('statement-options')) return response({ cycles: [cycle], payees: [payee], schedules: [], asOf: '2026-12-05' });
    if (url.endsWith('statement-runs')) return response({ accepted: true }, 202);
    if (url.includes('statement-queue')) return response({ rows: clone(rows), run: { running: false, errors: [] } });
    if (url.endsWith('statement-reviews')) { rows[0] = { ...rows[0], review, status: 'reviewed' }; return response(review, 201); }
    if (url.endsWith('statement-releases')) { rows[0] = { ...rows[0], status: 'released', release: { current: true, at: review.at } }; return response({ releases: [] }, 201); }
    if (url.endsWith('/statements')) return response({ statements: [document] });
    if (url.endsWith('/statements/draft')) return response(document);
    if (url.endsWith('/statement-questions')) return response({ questions: [] });
    throw new Error('Unexpected fixture route ' + url);
  });
});
afterEach(() => jest.restoreAllMocks());

test('automatic cycle drafts lead through accounting review to individual provider release without amount editing', async () => {
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open VDP' }));
  await screen.findByRole('article', { name: 'Statement for Example Transit' });
  expect(global.fetch.mock.calls.some(([url, options]) => url.endsWith('statement-runs') && options.method === 'POST')).toBe(true);
  expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Mark reviewed' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Push to provider' }));
  await screen.findByText('1 VDP pushed to provider portals.');
  const body = JSON.parse(global.fetch.mock.calls.find(([url]) => url.endsWith('statement-releases'))[1].body);
  expect(body).toEqual({ entries: [{ statementId: 'draft', reviewId: 'review' }] });
  expect(await screen.findByText(/Awaiting provider/)).toBeInTheDocument();
});

test('batch selection includes only reviewed providers with portal access, excluding independent and missing-data VDPs', async () => {
  rows = [{ ...readyRow, review, status: 'reviewed' }, { ...readyRow, id: 'individual', payee: { id: 'operator', type: 'operator', name: 'Independent Operator' }, review, status: 'reviewed', portalAvailable: false },
    { ...readyRow, id: 'missing', payee: { id: 'missing', type: 'provider', name: 'Needs Data' }, status: 'needs_data', readiness: { ready: false, gaps: [{ code: 'miles', message: 'Missing mileage' }] } }];
  render(<StatementQueue division={division} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Select all reviewed providers (1)' }));
  expect(screen.getByRole('checkbox', { name: 'Select Independent Operator' })).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: 'Select Needs Data' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Push selected (1)' }));
  await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url.endsWith('statement-releases'))).toBe(true));
  expect(JSON.parse(global.fetch.mock.calls.find(([url]) => url.endsWith('statement-releases'))[1].body).entries).toHaveLength(1);
});

test('an incomplete Pivit import has a specific status and still protects review until refreshed', async () => {
  rows[0] = { ...readyRow, status: 'needs_data', readiness: { ready: false, amountCents: 10000,
    gaps: [{ code: 'tui_attendance', records: [{ issueKind: 'pivit_timing_import', date: '2026-11-18', route: '309' }] }] } };
  render(<StatementQueue division={division} />);
  expect(await screen.findByText('Awaiting Pivit refresh')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open VDP' }));
  expect(await screen.findByRole('button', { name: 'Mark reviewed' })).toBeDisabled();
  expect(screen.getByText('Awaiting Pivit refresh')).toBeInTheDocument();
});

test('missing inputs block review and offer a compact download; read-only staff cannot review or release', async () => {
  const onResolve = jest.fn(); rows[0] = { ...readyRow, status: 'needs_data', readiness: { ready: false, amountCents: 10000, gaps: [{ code: 'core_rate', category: 'Contract settings', message: 'Enter provider rates', action: 'Complete the profile terms.', destination: 'contracting' }] } };
  const { unmount } = render(<StatementQueue division={division} onResolve={onResolve} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open VDP' }));
  expect(await screen.findByRole('button', { name: 'Mark reviewed' })).toBeDisabled();
  const card = within(screen.getByRole('region', { name: 'Items to resolve' }));
  expect(card.getByRole('button', { name: 'Download Excel' })).toBeInTheDocument();
  expect(card.queryByRole('table')).not.toBeInTheDocument();
  expect(onResolve).not.toHaveBeenCalled();
  unmount(); sessionStorage.clear(); rows = [readyRow];
  render(<PermissionContext.Provider value={{ role: 'staff', permissions: ['statements.view'] }}><StatementQueue division={division} /></PermissionContext.Provider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Open VDP' }));
  await screen.findByRole('article', { name: 'Statement for Example Transit' });
  expect(screen.queryByRole('button', { name: 'Mark reviewed' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Push to provider' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Refresh from source' })).not.toBeInTheDocument();
});
