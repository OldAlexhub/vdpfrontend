import { useState } from 'react';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import DivisionWorkspace from './DivisionWorkspace';
import CalculationEngine from './CalculationEngine';
import { PermissionContext } from './Permissions';

const division = { id: 'division', code: 'DIV_10', name: 'Division 10', serviceType: 'standard' };
const document = (id) => ({ filename: `${id}.pdf`, pages: 4, startPage: 1, url: `/api/staff/divisions/division/calculation-engine/documents/${id}` });
const schedules = [{ id: 'day', name: 'Day service', tuiMode: 'tui', paymentBasis: 'Per trip', agreementId: 'tui-agreement', documentYear: 2026, status: 'template', source: document('day'), rules: { model: 'trip', baseMiles: 5, flatMiles: 8 }, rates: [{ role: 'core', label: 'Per-trip core guarantee', amountCents: 2010, unit: 'trip', page: 1 }], notes: [], reviewNotes: [], missingRateCount: 0 },
  { id: 'standard', name: 'Standard per trip', tuiMode: 'non_tui', paymentBasis: 'Per trip', agreementId: 'standard-agreement', documentYear: 2026, status: 'template', source: document('standard'), rules: { model: 'trip', baseMiles: 5, flatMiles: 8 }, rates: [{ role: 'core', label: 'Trip rate', amountCents: null, unit: 'trip', page: 1 }], notes: [], reviewNotes: ['Rate is blank in the supplied document.'], missingRateCount: 1 }];
const agreements = [{ id: 'tui-agreement', name: 'TUI service agreement', tuiMode: 'tui', documentYear: 2027, source: document('tui-agreement'), scheduleIds: ['day'] }, { id: 'standard-agreement', name: 'Non-TUI service agreement', tuiMode: 'non_tui', documentYear: 2027, source: document('standard-agreement'), scheduleIds: ['standard'] }];
const catalog = { schedules, agreements, on: '2026-12-03', today: '2026-12-03' };
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const onSessionExpired = jest.fn();
function Harness() { const [view, setView] = useState('schedules'); return <CalculationEngine division={division} view={view} onViewChange={setView} onSessionExpired={onSessionExpired} />; }
beforeEach(() => { global.fetch = jest.fn(async () => response(catalog)); onSessionExpired.mockClear(); });
afterEach(() => jest.restoreAllMocks());

test('Schedule A selection follows its TUI flag to the agreement and returns to the same schedule', async () => {
  render(<Harness />);
  expect(await screen.findByDisplayValue('20.10')).toBeInTheDocument();
  expect(within(screen.getByRole('article', { name: 'Schedule A details' })).getByText('TUI service agreement')).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('group', { name: 'Schedule A engines' })).getByRole('button', { name: /Standard per trip/ }));
  expect(screen.getByLabelText('Rate 1 amount')).toHaveValue('');
  expect(screen.getByText('Rate is blank in the supplied document.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'View agreement' }));
  expect(screen.getByRole('heading', { name: 'Non-TUI service agreement' })).toBeInTheDocument();
  fireEvent.click(screen.getByText(/Reference documents/));
  expect(screen.getByRole('link', { name: /Non-TUI service agreement/ })).toHaveAttribute('href', '/document?source=%2Fstaff%2Fdivisions%2Fdivision%2Fcalculation-engine%2Fdocuments%2Fstandard-agreement#page=1');
  fireEvent.click(within(screen.getByRole('article', { name: 'Service agreement details' })).getByRole('button', { name: /Standard per trip/ }));
  expect(screen.getByRole('heading', { name: 'Standard per trip' })).toBeInTheDocument();
  expect(global.fetch.mock.calls.every(([url]) => url.includes('/staff/divisions/division/calculation-engine'))).toBe(true);
});

test('current provider commitments load on request, preserve missing values and filter mismatches', async () => {
  global.fetch = jest.fn(async (url) => response(url.endsWith('/contract-hours') ? { asOf: '2026-12-03', basis: 'Master scheduled revenue hours per recurring week', unownedAssignments: 0, counts: { matched: 1, different: 1, missing: 1, review: 0 }, rows: [
    { providerId: 'a', providerName: 'Matching provider', compassHours: 40, orionHours: 40, difference: 0, status: 'matched' },
    { providerId: 'b', providerName: 'Different provider', compassHours: 35, orionHours: 40, difference: -5, status: 'different' },
    { providerId: 'c', providerName: 'Missing provider', compassHours: null, orionHours: 0, difference: null, status: 'missing' },
  ] } : catalog));
  render(<Harness />);
  await screen.findByDisplayValue('20.10');
  expect(global.fetch.mock.calls.some(([url]) => url.endsWith('/contract-hours'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Compare current commitments' }));
  expect(await screen.findByText('Different provider')).toBeInTheDocument();
  expect(screen.getAllByText('Not available').length).toBe(2);
  fireEvent.click(within(screen.getByRole('group', { name: 'Contracted hours status' })).getByRole('button', { name: 'Difference 1' }));
  expect(screen.getByText('-5.00')).toBeInTheDocument();
  expect(screen.queryByText('Matching provider')).not.toBeInTheDocument();
});

test('missing division templates remain empty and hours failure does not hide the library', async () => {
  global.fetch.mockResolvedValueOnce(response({ ...catalog, schedules: [] }));
  const { unmount } = render(<Harness />);
  expect(await screen.findByText('No engines configured for this date')).toBeInTheDocument();
  expect(screen.queryByDisplayValue('20.10')).not.toBeInTheDocument();
  unmount();
  global.fetch = jest.fn(async (url) => url.endsWith('/contract-hours') ? response({ message: 'Comparison unavailable' }, 503) : response(catalog));
  render(<Harness />);
  fireEvent.click(await screen.findByRole('button', { name: 'Compare current commitments' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Comparison unavailable');
  expect(screen.getByDisplayValue('20.10')).toBeInTheDocument();
});

test('Calculation Engine is a separate sidebar section and asset state is retained on return', async () => {
  global.fetch = jest.fn(async (url) => response(url.includes('/calculation-engine') ? catalog : url.endsWith('/contracting') ? { payees: [] } : { period: { from: '2026-10-01', to: '2026-12-03' }, historyStartDate: '2026-10-01', asOf: '2026-12-03', providers: [], operators: [], vehicles: [] }));
  render(<DivisionWorkspace division={division} onBack={jest.fn()} onSessionExpired={onSessionExpired} />);
  await screen.findByText('No providers reported for this division yet.');
  const navigation = within(screen.getByRole('navigation', { name: 'Division sections' }));
  fireEvent.click(navigation.getByRole('button', { name: 'Assets', exact: true }));
  expect(navigation.getByRole('button', { name: 'Assets', exact: true })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('navigation', { name: 'Asset types' })).not.toBeInTheDocument();
  fireEvent.click(navigation.getByRole('button', { name: 'Assets', exact: true }));
  expect(screen.getByRole('navigation', { name: 'Asset types' })).toBeVisible();
  fireEvent.click(navigation.getByRole('button', { name: 'Calculation Engine' }));
  expect(await screen.findByRole('heading', { name: 'Calculation Engine' })).toBeInTheDocument();
  expect(screen.queryByLabelText('From')).not.toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'Calculation Engine sections' })).toBeInTheDocument();
  fireEvent.click(navigation.getByRole('button', { name: 'Calculation Engine', exact: true }));
  expect(screen.queryByRole('navigation', { name: 'Calculation Engine sections' })).not.toBeInTheDocument();
  expect(screen.getByRole('article', { name: 'Schedule A details' })).toBeInTheDocument();
  fireEvent.click(navigation.getByRole('button', { name: 'Calculation Engine', exact: true }));
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Calculation Engine sections' })).getByRole('button', { name: 'Service Agreement' }));
  expect(await screen.findByRole('article', { name: 'Service agreement details' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open profile setup' }));
  expect(await screen.findByRole('table', { name: 'Profile setup' })).toBeInTheDocument();
  expect(navigation.getByRole('button', { name: 'Contracting', exact: true })).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(navigation.getByRole('button', { name: 'Assets' }));
  await waitFor(() => expect(screen.getByLabelText('From')).toHaveValue('2026-10-01'));
  expect(screen.queryByRole('button', { name: 'Payment schedule' })).not.toBeInTheDocument();
});

test('rate edits save a new dated version and allow viewing an earlier date', async () => {
  const updated = { ...catalog, on: '2026-12-10', schedules: [{ ...schedules[0], rules: { model: 'trip', baseMiles: 5, flatMiles: 8 }, rates: [{ role: 'core', label: 'Per-trip core guarantee', amountCents: 2500, unit: 'trip', page: null }], selectedRevision: { number: 1, effectiveFrom: '2026-12-10', effectiveThrough: null } }, schedules[1]] };
  global.fetch = jest.fn(async (url, options) => {
    if (options?.method === 'POST') return response({ revisionId: 'revision-1', effectiveFrom: '2026-12-10' }, 201);
    return response(url.endsWith('?on=2026-12-10') ? updated : catalog);
  });
  render(<Harness />);
  await screen.findByRole('form', { name: 'Update Schedule A' });
  expect(screen.getByLabelText('Effective from')).toHaveAttribute('min', '2026-12-03');
  fireEvent.change(screen.getByLabelText('Effective from'), { target: { value: '2026-12-10' } });
  fireEvent.change(screen.getByLabelText('Rate 1 amount'), { target: { value: '25.00' } });
  fireEvent.change(screen.getByLabelText('Change note'), { target: { value: 'Annual update' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save new version' }));
  await screen.findByText(/Version saved from 2026-12-10/);
  expect(await screen.findByDisplayValue('25.00')).toBeInTheDocument();
  const save = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(save[0]).toContain('/engines/day/versions');
  expect(JSON.parse(save[1].body)).toMatchObject({ effectiveFrom: '2026-12-10', expectedRevisionId: null, reason: 'Annual update', terms: { rates: [{ amount: '25.00' }] } });
  expect(screen.getByRole('form', { name: 'Update Schedule A' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('View terms for date'), { target: { value: '2026-12-09' } });
  fireEvent.click(screen.getByRole('button', { name: 'View', exact: true }));
  expect(await screen.findByDisplayValue('20.10')).toBeInTheDocument();
});

test('failed saves retain edits and cancellation does not write a revision', async () => {
  global.fetch = jest.fn(async (_, options) => options?.method === 'POST' ? response({ message: 'Someone saved a newer version. Refresh first.' }, 409) : response(catalog));
  render(<Harness />);
  await screen.findByRole('form', { name: 'Update Schedule A' });
  fireEvent.change(screen.getByLabelText('Rate 1 amount'), { target: { value: '30.00' } });
  fireEvent.change(screen.getByLabelText('Change note'), { target: { value: 'Correction' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save new version' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Someone saved a newer version');
  expect(screen.getByLabelText('Rate 1 amount')).toHaveValue('30.00');
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
  expect(global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
  expect(screen.getByDisplayValue('20.10')).toBeInTheDocument();
});

test('service agreement amendments use their own dated version flow', async () => {
  global.fetch = jest.fn(async (_, options) => options?.method === 'POST' ? response({ revisionId: 'agreement-version', effectiveFrom: '2026-12-03' }, 201) : response(catalog));
  render(<Harness />);
  fireEvent.click(await screen.findByRole('button', { name: 'View agreement' }));
  expect(screen.queryByLabelText('Rate 1 amount')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Agreement amendments / terms'), { target: { value: 'Amended notice period: 30 days' } });
  fireEvent.change(screen.getByLabelText('Change note'), { target: { value: 'Notice period updated' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save new version' }));
  await screen.findByText(/Version saved from/);
  const save = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(save[0]).toContain('/agreements/tui-agreement/versions');
  expect(JSON.parse(save[1].body).terms.notes).toBe('Amended notice period: 30 days');
});

test('shared engines direct payee setup to Contracting with the existing access permissions', async () => {
  const onContracting = jest.fn();
  const props = { division, view: 'schedules', onViewChange: jest.fn(), onSessionExpired, onContracting };
  const { rerender } = render(<CalculationEngine {...props} />);
  await screen.findByDisplayValue('20.10');
  expect(screen.queryByLabelText('Settings for')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Provider')).not.toBeInTheDocument();
  expect(screen.getByText(/Reference documents/).closest('details')).not.toHaveAttribute('open');
  fireEvent.click(screen.getByRole('button', { name: 'Open profile setup' }));
  expect(onContracting).toHaveBeenCalledTimes(1);
  expect(global.fetch.mock.calls.every(([url]) => !url.includes('providerId=') && !url.endsWith('/providers'))).toBe(true);
  rerender(<PermissionContext.Provider value={{ role: 'staff', permissions: ['engines.view'] }}><CalculationEngine {...props} /></PermissionContext.Provider>);
  await screen.findByRole('article', { name: 'Schedule A details' });
  expect(screen.queryByRole('button', { name: 'Open profile setup' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save new version' })).toBeDisabled();
});

test('staff can create an engine without a document and immediately fill its blank rates', async () => {
  let created = false;
  const independent = { ...schedules[1], id: 'engine-new', name: 'Independent engine', source: null, reviewNotes: [] };
  global.fetch = jest.fn(async (_, options) => {
    if (options?.method === 'POST') { created = true; return response({ id: 'engine-new', effectiveFrom: catalog.today }, 201); }
    return response(created ? { ...catalog, schedules: [...schedules, independent] } : catalog);
  });
  render(<Harness />);
  fireEvent.click(await screen.findByRole('button', { name: 'New engine' }));
  fireEvent.change(screen.getByLabelText('Engine name'), { target: { value: 'Independent engine' } });
  fireEvent.change(screen.getByLabelText('New engine method'), { target: { value: 'trip' } });
  fireEvent.change(screen.getByLabelText('New engine TUI'), { target: { value: 'non_tui' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create engine', exact: true }));
  await screen.findByRole('heading', { name: 'Independent engine' });
  expect(screen.getByLabelText('Rate 1 amount')).toHaveValue('');
  const save = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(save[0]).toMatch(/calculation-engine\/engines$/);
  expect(JSON.parse(save[1].body)).toEqual({ name: 'Independent engine', model: 'trip', tuiMode: 'non_tui', effectiveFrom: catalog.today });
  fireEvent.click(screen.getByText(/Reference documents/));
  expect(screen.queryByRole('link', { name: /Independent engine/ })).not.toBeInTheDocument();
});
