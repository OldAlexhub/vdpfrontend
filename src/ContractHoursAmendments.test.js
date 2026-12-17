import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ContractHoursAmendments from './ContractHoursAmendments';
import { PermissionContext } from './Permissions';

const value = { current: null, expectedRevisionId: null, history: [] };
const props = { divisionId: 'division', providerId: 'provider', value, on: '2026-12-13', onSaved: jest.fn(), onSessionExpired: jest.fn() };
beforeEach(() => { jest.clearAllMocks(); global.fetch = jest.fn(async () => ({ ok: true, status: 201, json: async () => ({ effectiveFrom: '2026-11-23' }) })); });
afterEach(() => jest.restoreAllMocks());

test.each(['', '19.5'])('a backdated route amendment uses the dated provider schedule with optional hours "%s"', async hours => {
  const route = { route: '101', days: ['MON', 'TUE'], start: '06:00', end: '16:00' };
  const schedule = { id: 'schedule', tuiMode: 'tui', selectedRevision: { id: 'dated' }, contractCore: { routes: [route] } };
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({
    owner: { type: 'provider', id: props.providerId }, hoursAmendments: { ...value, expectedRevisionId: 'head', timezone: 'America/Chicago' },
    view: { on: '2026-11-23', activeEngineId: schedule.id, schedules: [schedule] }, compassWeek: { hours: 19 },
  }) });
  render(<ContractHoursAmendments {...props} divisionCode="DIV_13" />);
  fireEvent.click(screen.getByRole('button', { name: 'Amend Schedule A routes' }));
  fireEvent.change(screen.getByLabelText('Effective Monday'), { target: { value: '2026-11-23' } });
  fireEvent.click(screen.getByRole('button', { name: 'Load route windows' }));
  expect(await screen.findByLabelText('Contract start 1')).toHaveValue('06:00');
  expect(global.fetch.mock.calls[0][0]).toMatch(/contracts\?on=2026-11-23$/);
  fireEvent.change(screen.getByLabelText('Contract days 1'), { target: { value: 'mon, tue, fri' } });
  fireEvent.change(screen.getByLabelText('Contract end 1'), { target: { value: '15:00' } });
  fireEvent.change(screen.getByLabelText('Reason / reference'), { target: { value: 'Dated route change' } });
  if (hours) fireEvent.change(screen.getByLabelText('New weekly hours (optional)'), { target: { value: hours } });
  fireEvent.click(screen.getByRole('button', { name: 'Save route amendment' }));
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledWith('2026-11-23'));
  expect(JSON.parse(global.fetch.mock.calls[1][1].body)).toEqual({ effectiveFrom: '2026-11-23', expectedRevisionId: 'head',
    reason: 'Dated route change', ...(hours ? { weeklyHours: Number(hours) } : {}),
    routeSchedule: { scheduleRevisionId: 'dated', routes: [{ ...route, days: ['MON', 'TUE', 'FRI'], end: '15:00' }] } });
});

test('a historical hours amendment uses three inputs and sends only hours, date, reason and the revision head', async () => {
  render(<ContractHoursAmendments {...props} />);
  fireEvent.click(screen.getByRole('button', { name: 'Amend contracted hours' }));
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Weekly hours'), { target: { value: '242.5' } });
  fireEvent.change(screen.getByLabelText('Effective Monday'), { target: { value: '2026-11-23' } });
  fireEvent.change(screen.getByLabelText('Reason / reference'), { target: { value: 'Larry confirmed run-cut change' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save hours amendment' }));
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledWith('2026-11-23'));
  expect(global.fetch.mock.calls[0][0]).toBe('/api/staff/divisions/division/profiles/providers/provider/contracts/hours');
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ weeklyHours: 242.5, effectiveFrom: '2026-11-23', reason: 'Larry confirmed run-cut change', expectedRevisionId: null });
});

test('midweek dates do not submit and stale saves retain the entered amendment', async () => {
  global.fetch = jest.fn(async () => ({ ok: false, status: 409, json: async () => ({ message: 'Someone saved a newer hours amendment. Refresh this profile before saving.' }) }));
  render(<ContractHoursAmendments {...props} />);
  fireEvent.click(screen.getByRole('button', { name: 'Amend contracted hours' }));
  fireEvent.change(screen.getByLabelText('Weekly hours'), { target: { value: '242.5' } });
  fireEvent.change(screen.getByLabelText('Reason / reference'), { target: { value: 'Run-cut change' } });
  fireEvent.change(screen.getByLabelText('Effective Monday'), { target: { value: '2026-11-25' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save hours amendment' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose a Monday');
  expect(global.fetch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Effective Monday'), { target: { value: '2026-11-23' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save hours amendment' }));
  expect(await screen.findByText(/Someone saved a newer/)).toBeInTheDocument();
  expect(screen.getByLabelText('Weekly hours')).toHaveValue(242.5);
  expect(props.onSaved).not.toHaveBeenCalled();
});

test('view-only staff can inspect amendment history without edit controls', () => {
  const amendment = { id: 'amendment', weeklyHours: 242.5, effectiveFrom: '2026-11-23', createdAt: '2026-12-13T17:00:00Z', createdBy: { name: 'Accounting' }, reason: 'Run-cut change' };
  render(<PermissionContext.Provider value={{ role: 'staff', permissions: ['contracts.view'] }}><ContractHoursAmendments {...props} value={{ current: amendment, expectedRevisionId: amendment.id, history: [amendment] }} /></PermissionContext.Provider>);
  expect(screen.getByText('Hours amendment history (1)')).toBeInTheDocument();
  expect(screen.getByText('Run-cut change')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Amend contracted hours' })).not.toBeInTheDocument();
});
