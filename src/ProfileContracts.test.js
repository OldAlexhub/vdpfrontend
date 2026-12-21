import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ProfileContracts from './ProfileContracts';
import ContractBadge from './ContractBadge';

const division = { id: 'division', code: 'DIV_13', name: 'Division 13' };
const owner = { id: 'operator', key: 'operator:operator', name: 'Alex Operator', type: 'operator', hasOperations: true };
const schedule = { id: 'trip', name: 'Shared trip style', tuiMode: 'non_tui', paymentBasis: 'trip', agreementId: 'agreement', notes: [], inherited: true, rates: [{ label: 'Trip rate', role: 'core', unit: 'trip', amountCents: 2000 }], rules: { model: 'trip', baseMiles: 5, flatMiles: 8 }, latestRevisionId: null };
const agreement = { id: 'agreement', name: 'Non-TUI agreement', tuiMode: 'non_tui', notes: [], inherited: true, latestRevisionId: null };
const fixture = { profile: { id: owner.id, name: owner.name }, group: false, owner, owners: [owner], status: { code: 'schedule_a_needed', attention: true, message: 'Schedule A data needed' },
  view: { on: '2026-12-04', today: '2026-12-04', operatorId: owner.id, schedules: [schedule], agreements: [agreement] } };
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
beforeEach(() => { global.fetch = jest.fn(async (url, options) => response(options.method === 'POST' ? { effectiveFrom: '2026-12-04' } : fixture)); });
afterEach(() => jest.restoreAllMocks());

test('a provider can enter hours first and only gets a mismatch once Compass has an assignment', async () => {
  const provider = { ...owner, id: 'provider', key: 'provider:provider', type: 'provider' };
  const show = (status, hours) => {
    global.fetch = jest.fn(async () => response({ ...fixture, owner: provider, owners: [provider],
      compassWeek: { from: '2026-11-23', hours, breakRule: { minutes: 30 } },
      comparison: { status, signedHours: 48, hours, differenceHours: hours == null ? null : 48 - hours },
      hoursAmendments: { history: [], expectedRevisionId: null, current: null } }));
    return render(<ProfileContracts division={division} kind="providers" id={provider.id} onSessionExpired={jest.fn()} />);
  };
  const waiting = show('awaiting_assignment', null);
  expect(await screen.findByText(/Awaiting Compass assignment/)).toBeInTheDocument();
  expect(screen.queryByText(/Hours differ/)).not.toBeInTheDocument();
  expect(screen.getByText('Amend Schedule A')).toBeEnabled();
  waiting.unmount();
  const assigned = show('different', 47.5);
  expect(await screen.findByText(/Hours differ · 48 signed, 47.5 assigned/)).toBeInTheDocument();
  expect(screen.getByText(/30 min lunch/)).toBeInTheDocument();
  assigned.unmount();
  show('matching', 48);
  expect(await screen.findByText('Signed hours match Compass.')).toBeInTheDocument();
  expect(screen.queryByText(/Hours differ/)).not.toBeInTheDocument();
});

test('provider Schedule A hours remain an agreement reference while the Compass Monday master controls weekly statement targets', async () => {
  const provider = { ...owner, id: 'provider', key: 'provider:provider', type: 'provider' };
  const contractCore = { weeklyHours: 57.5, timezone: 'America/Chicago', routes: [{ route: '308', days: ['MON'], start: '06:00', end: '18:00' }] };
  const tuiSchedule = { ...schedule, tuiMode: 'tui', contractCore, tui: { enabled: true, method: 'review', tiers: [] } };
  global.fetch = jest.fn(async (url, options) => response(options.method === 'POST' ? { effectiveFrom: '2026-12-04' }
    : { ...fixture, owner: provider, owners: [provider], view: { ...fixture.view, operatorId: null, providerId: provider.id, schedules: [tuiSchedule] } }));
  render(<ProfileContracts division={division} kind="providers" id={provider.id} onSessionExpired={jest.fn()} />);
  expect(await screen.findByLabelText('Schedule A weekly hours reference')).toHaveValue(57.5);
  expect(screen.getByText(/target stays fixed through Sunday/)).toBeInTheDocument();
  expect(screen.queryByLabelText('Contracted weekly core hours')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Change note'), { target: { value: 'Keep entered agreement reference' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save provider version' }));
  await waitFor(() => expect(global.fetch.mock.calls.some(([, options]) => options.method === 'POST')).toBe(true));
  const body = JSON.parse(global.fetch.mock.calls.find(([, options]) => options.method === 'POST')[1].body);
  expect(body.terms.contractCore).toEqual(contractCore);
});

test('Division 13 tier table toggles TUI without changing rates, tiers, agreement or typed owner', async () => {
  const tui = { enabled: true, method: 'distance_bands', tiers: [{ minPercent: 90, baseCents: 1820, middleCents: 2244, mileCents: 195 }, { minPercent: 98, baseCents: 1950, middleCents: 2409, mileCents: 200 }] };
  const contractCore = { weeklyHours: 57.5, timezone: 'America/Chicago', routes: [{ route: '308', days: ['MON', 'TUE', 'WED', 'THU', 'FRI'], start: '06:00', end: '18:00' }] };
  const tiersSchedule = { ...schedule, tuiMode: 'tui', tui, contractCore, rules: { model: 'distance', baseMiles: 5, flatMiles: 8 }, rates: [
    { label: 'Core', role: 'core', amountCents: 1690, unit: 'trip' }, { label: 'Middle', role: 'middle_band', amountCents: 2145, unit: 'trip' },
    { label: 'Extra', role: 'excess_mile', amountCents: 190, unit: 'mile' }, { label: 'Top-up', role: 'incentive', amountCents: 260, unit: 'trip' },
  ] };
  global.fetch = jest.fn(async (url, options) => response(options.method === 'POST' ? { effectiveFrom: '2026-12-04' } : { ...fixture, view: { ...fixture.view, schedules: [tiersSchedule], agreements: [{ ...agreement, tuiMode: 'tui' }] } }));
  render(<ProfileContracts division={division} kind="operators" id={owner.id} onSessionExpired={jest.fn()} />);
  const toggle = await screen.findByRole('checkbox', { name: /Apply TUI/ });
  expect(toggle).toBeChecked();
  expect(screen.getByRole('table', { name: 'TUI tiers' })).toBeInTheDocument();
  expect(screen.getByLabelText('Tier 1 middle-mile fare')).toHaveValue('22.44');
  expect(screen.getByLabelText('Tier 2 middle-mile fare')).toHaveValue('24.09');
  expect(screen.getByLabelText('Schedule A weekly hours reference')).toHaveValue(57.5);
  expect(screen.getByLabelText('Contract route 1')).toHaveValue('308');
  fireEvent.change(screen.getByLabelText('Schedule A weekly hours reference'), { target: { value: '55' } });
  fireEvent.change(screen.getByLabelText('Contract days 1'), { target: { value: 'mon tue wed thu fri' } });
  fireEvent.click(toggle);
  expect(toggle).not.toBeChecked();
  expect(screen.getByLabelText('Tier 1 middle-mile fare')).toBeEnabled();
  fireEvent.click(toggle); fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText('Change note'), { target: { value: 'TUI suspended' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save operator version' }));
  await waitFor(() => expect(global.fetch.mock.calls.some(([,options]) => options.method === 'POST')).toBe(true));
  const body = JSON.parse(global.fetch.mock.calls.find(([,options]) => options.method === 'POST')[1].body);
  expect(body).toMatchObject({ operatorId: owner.id, terms: { tuiMode: 'tui', agreementId: 'agreement', tui: { ...tui, enabled: false }, contractCore: { ...contractCore, weeklyHours: 55 } } });
  expect(body.terms.rates.map((row) => row.amount)).toEqual(['16.90', '21.45', '1.90', '2.60']);
});

test('an independent operator edits their own rates while the selected style stays fixed', async () => {
  render(<ProfileContracts division={division} kind="operators" id={owner.id} onSessionExpired={jest.fn()} />);
  expect(await screen.findByText('Schedule A data needed')).toBeInTheDocument();
  expect(within(screen.getByRole('table', { name: 'Schedule A fields' })).getByText(/Per completed trip/)).toBeInTheDocument();
  expect(screen.queryByLabelText('Calculation method')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Rate 1 purpose')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Rate 1 amount')).toBeEnabled();
  fireEvent.change(screen.getByLabelText('Rate 1 amount'), { target: { value: '25.00' } });
  fireEvent.change(screen.getByLabelText('Change note'), { target: { value: 'Individual operator price' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save operator version' }));
  await waitFor(() => expect(global.fetch.mock.calls.some(([,options]) => options.method === 'POST')).toBe(true));
  const post = global.fetch.mock.calls.find(([,options]) => options.method === 'POST');
  expect(JSON.parse(post[1].body)).toMatchObject({ providerId: null, operatorId: owner.id, terms: { profileContract: true, rates: [{ amount: '25.00', role: 'core', unit: 'trip' }] } });
  await screen.findByRole('button', { name: 'Service agreement', exact: true });
  fireEvent.click(screen.getByRole('button', { name: 'Service agreement', exact: true }));
  expect(await screen.findByRole('form', { name: 'Update service agreement' })).toBeInTheDocument();
  expect(within(screen.getByRole('table', { name: 'Service agreement fields' })).getByLabelText('Service terms')).toBeInTheDocument();
});

test('regular operators show and edit provider terms without creating an operator contract', async () => {
  const provider = { id: 'provider', name: 'Example Transit', key: 'provider:provider', type: 'provider', hasOperations: true };
  global.fetch = jest.fn(async () => response({ ...fixture, owner: provider, owners: [provider], view: { ...fixture.view, operatorId: null, providerId: provider.id } }));
  render(<ProfileContracts division={division} kind="operators" id="regular-operator" onSessionExpired={jest.fn()} />);
  expect(await screen.findByText(/Provider contract: Example Transit/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save provider version' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save operator version' })).not.toBeInTheDocument();
});

test('group profiles direct staff to individual operators and quiet inactive records do not show missing-data badges', async () => {
  global.fetch = jest.fn(async () => response({ ...fixture, group: true, owner: null, owners: [], view: null, status: null }));
  render(<ProfileContracts division={division} kind="providers" id="group" onSessionExpired={jest.fn()} />);
  expect(await screen.findByText(/Each receives an individual statement/)).toBeInTheDocument();
  expect(screen.queryByRole('form', { name: 'Update Schedule A' })).not.toBeInTheDocument();
  const badge = render(<ContractBadge status={{ code: 'not_required', attention: false, message: 'No operations yet' }} />);
  expect(badge.container).toBeEmptyDOMElement();
});

test('an operator who moved to a provider can still open their earlier individual contract', async () => {
  const provider = { id: 'provider', name: 'Example Transit', key: 'provider:provider', type: 'provider', hasOperations: true };
  global.fetch = jest.fn(async (url) => response({ ...fixture, owner: url.includes('owner=operator') ? owner : provider, owners: [provider,owner] }));
  render(<ProfileContracts division={division} kind="operators" id={owner.id} onSessionExpired={jest.fn()} />);
  fireEvent.change(await screen.findByLabelText('Contract owner'), { target: { value: owner.key } });
  expect(await screen.findByText(/Individual contract and statement for Alex Operator/)).toBeInTheDocument();
  expect(within(screen.getByRole('group', { name: 'Contract fields' })).getByRole('button', { name: 'Schedule A' })).toHaveAttribute('aria-pressed','true');
});

test('a refreshed Compass verification preserves an open amendment and removes the green mark if windows drift', async () => {
  const provider = { ...owner, id: 'provider', key: 'provider:provider', type: 'provider' };
  let status = 'pending_sync';
  global.fetch = jest.fn(async () => response({ ...fixture, owner: provider, owners: [provider],
    compassWeek: { from: '2026-11-23', hours: 48 },
    comparison: { status: 'matching', signedHours: 48, hours: 48, verification: { status, routes: true } },
    hoursAmendments: { history: [], expectedRevisionId: 'amendment', current: null } }));
  const onSessionExpired = jest.fn();
  const profile = step => <ProfileContracts division={division} kind="providers" id={provider.id} checkRevision={step} onSessionExpired={onSessionExpired} />;
  const { rerender } = render(profile(0));
  expect(await screen.findByText(/Waiting for the next Compass sync/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Amend Schedule A'));
  fireEvent.change(screen.getByLabelText('Effective Monday'), { target: { value: '2026-11-30' } });
  status = 'verified';
  rerender(profile(1));
  expect(await screen.findByText(/✓ Verified · Compass hours and route windows/)).toBeInTheDocument();
  expect(screen.getByLabelText('Effective Monday')).toHaveValue('2026-11-30');
  status = 'routes_differ';
  rerender(profile(2));
  expect(await screen.findByText(/Compass routes, days or times differ/)).toBeInTheDocument();
  expect(screen.queryByText(/✓ Verified/)).toBeNull();
});
