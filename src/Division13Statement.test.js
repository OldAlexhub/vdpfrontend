import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import StatementDocument from './StatementDocument';

const week = { from: '2026-11-16', to: '2026-11-22', contractedHours: 40, attainment: .9, tier: '90% TUI tier', summary: { completedTrips: 1 }, tui: { records: 1, hours: 36 }, calculation: { estimatedCoreCents: 1690, earnedIncentiveCents: 130 } };
const statement = { division: { code: 'DIV_13' }, provider: { name: 'Example Transit' }, cycle: { startDate: week.from, endDate: '2026-11-29' },
  terms: [{ from: week.from, through: week.to, schedule: { tui: { enabled: true, tiers: [{ minPercent: 90 }, { minPercent: 98 }] } } }],
  weekly: [week], operators: [{ id: 'operator', name: 'Alex', summary: { completedTrips: 1 }, tui: { hours: 36 }, calculation: week.calculation }], adjustments: [], financial: { status: 'available' },
  totals: { creditsCents: 0, deductionsCents: 0, leaseCents: 0, tollExpensesCents: 207 },
  calculation: { version: 14, status: 'ready', estimatedCoreCents: 1690, earnedIncentiveCents: 130, maximumTopUpCents: 260, incentiveComplete: true, knownSubtotalCents: 1820,
    lines: [{ date: week.from, operatorId: 'operator' }], gaps: [], tui: { rows: [{ operatorId: 'operator', date: week.from, hours: 36, route: '301' }] },
    tripDetailsComplete: true, tripDetails: [{ shortId: '12345', sourceId: 'private-full-database-identity', date: week.from, operatorId: 'operator', route: '301', miles: 3, band: '0-5 mi', tier: 90, coreCents: 1690, incentiveCents: 130 }] } };

test('draft correction submits only contracted hours for the chosen recipient and week', async () => {
  const save = jest.fn().mockResolvedValue({}), draft = { ...statement, payee: { type: 'provider', id: 'provider' } };
  const { rerender } = render(<StatementDocument statement={draft} onHoursCorrection={save} />);
  fireEvent.click(screen.getByRole('button', { name: /Edit contracted hours/ }));
  const form = within(screen.getByRole('form', { name: /Contracted hours for week/ }));
  fireEvent.change(form.getByLabelText('Contracted hours'), { target: { value: '42.5' } });
  fireEvent.change(form.getByLabelText('Reason'), { target: { value: 'Verified signed change' } });
  fireEvent.click(form.getByRole('button', { name: 'Save hours' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith({ weekFrom: week.from, payeeType: 'provider', payeeId: 'provider', hours: 42.5, reason: 'Verified signed change', expectedCorrectionId: null }));
  rerender(<StatementDocument statement={{ ...draft, status: 'released' }} onHoursCorrection={save} />);
  expect(screen.queryByRole('button', { name: /Edit contracted hours/ })).not.toBeInTheDocument();
});

test.each(['draft', 'released'])('the %s VDP shows the Compass target and separate signed hours', status => {
  const weekly = [{ ...week, commitment: { source: 'compass_master',
    signedSchedule: { weeklyHours: 50, effectiveFrom: week.from },
    compassComparison: { hours: 40, differenceHours: 10, differenceBasis: 'signed', status: 'different' },
  } }];
  render(<StatementDocument statement={{ ...statement, status, weekly }} showGapList={status === 'draft'} />);
  expect(screen.getByText('Compass Monday assignment')).toBeInTheDocument();
  expect(screen.getByText('Signed − Compass')).toBeInTheDocument();
  expect(screen.getByText('50')).toBeInTheDocument();
});

test('report shows the next TUI threshold and incremental opportunity, never the full database ID', () => {
  render(<StatementDocument statement={statement} />);
  expect(screen.getByRole('heading', { name: 'Your TUI and earning opportunity' })).toBeInTheDocument();
  expect(screen.getByText(/3.2 more qualifying hours/)).toBeInTheDocument();
  expect(screen.getByText('$1.30')).toBeInTheDocument();
  expect(screen.queryByText('private-full-database-identity')).not.toBeInTheDocument();
  const detail = screen.getByText('Alex / Operator detail', { selector: 'summary' }).parentElement;
  expect(detail.open).toBe(false);
  fireEvent(window, new Event('beforeprint'));
  expect(detail.open).toBe(true);
  expect(screen.getByText('12345')).toBeInTheDocument();
  fireEvent(window, new Event('afterprint'));
  expect(detail.open).toBe(false);
});

test('incomplete hours do not promise an incentive or misstate the earned tier', () => {
  render(<StatementDocument statement={{ ...statement, weekly: [{ ...week, attainment: null }], calculation: { ...statement.calculation, incentiveComplete: false, earnedIncentiveCents: null } }} />);
  expect(screen.getByText(/TUI is pending until/)).toBeInTheDocument();
  expect(screen.queryByText(/would add/)).not.toBeInTheDocument();
});

test('one warehouse transition VDP prints separate dated recipient sections and one combined amount', () => {
  const independent = { ...statement, payee: { type: 'operator', id: 'operator', name: 'Owner' }, provider: { name: 'Owner' },
    servicePeriod: { from: '2026-11-16', to: '2026-11-22' } };
  const provider = { ...statement, payee: { type: 'provider', id: 'company', name: 'Company' }, provider: { name: 'Company' },
    servicePeriod: { from: '2026-11-23', to: '2026-11-29' } };
  render(<StatementDocument statement={{ ...provider, recipientSections: [independent, provider],
    payeeTransition: { effectiveFrom: '2026-11-23' }, calculation: { ...statement.calculation, version: 1, knownSubtotalCents: 3640 } }} />);
  expect(screen.getByRole('heading', { name: 'Owner / Company' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Owner · Independent operator' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Company · Provider' })).toBeInTheDocument();
  expect(screen.getByText('$36.40')).toBeInTheDocument();
  expect(screen.getAllByText('Section subtotal')).toHaveLength(2);
  const details = screen.getAllByText('Alex / Operator detail', { selector: 'summary' }).map(row => row.parentElement);
  fireEvent(window, new Event('beforeprint')); expect(details.every(row => row.open)).toBe(true);
  fireEvent(window, new Event('afterprint')); expect(details.every(row => !row.open)).toBe(true);
});

test('the independent statement displays holiday hours and the later provider transition without changing its recipient', () => {
  const holidayWeek = { ...week, from: '2026-11-23', to: '2026-11-29', contractedHours: 34.5, holiday: { originalHours: 57.5, excludedHours: 23 }, tui: { hours: 35.9 }, attainment: 1 };
  render(<StatementDocument statement={{ ...statement, payee: { type: 'operator' }, provider: { name: 'Ellen Westra Mireles' },
    holidayCalculation: { dates: ['2026-11-26', '2026-11-27'] }, weekly: [holidayWeek],
    payeeTransition: { operatorName: 'Ellen Westra Mireles', providerName: 'CBJ', effectiveFrom: '2026-12-07' } }} />);
  const row = screen.getByRole('row', { name: /Nov 23, 2026 57.5 23 34.5 35.9 100%/ });
  expect(within(row).getByText('23')).toBeInTheDocument();
  expect(screen.getByText(/Holiday calculation: Nov 26, 2026, Nov 27, 2026/)).toBeInTheDocument();
  expect(screen.getByText(/Ellen Westra Mireles operated independently before CBJ service began on Dec 7, 2026/)).toBeInTheDocument();
  expect(screen.getByRole('article', { name: 'Statement for Ellen Westra Mireles' })).toBeInTheDocument();
});

test('only recalculated statements label additional hours as excluded from TUI',()=>{
  const current = {...statement,weekly:[{...week,additionalRouteHours:4}],
    calculation:{...statement.calculation,version:17,additionalServicePolicy:'div13_incentive_windows_v2'}};
  const {rerender} = render(<StatementDocument statement={current} />);
  expect(screen.getByText('Additional service excluded · 4 h')).toBeInTheDocument();
  rerender(<StatementDocument statement={{...current,status:'released',calculation:{
    ...statement.calculation,version:16,additionalServicePolicy:'div13_core_first_v1'}}} />);
  expect(screen.queryByText(/Additional service excluded/)).not.toBeInTheDocument();
});

test.each(['draft','released'])('daily TUI hours in the %s VDP follow service dates across a signed route change', status => {
  const base = { operatorId: 'operator', route: '302', status: 'complete', hours: 8, scheduledStartTime: '08:00' };
  const additional = { ...base, date: week.from, scheduledStartTime: '06:00', additionalService: true, hours: 0,
    additionalHours: 11 + 46 / 60, reason: 'Additional service outside Schedule A incentive hours.' };
  const rows = Object.freeze([{ ...base, date: '2026-11-25' }, { ...base, date: '2026-11-17' }, additional]);
  const terms = [ { from: week.from, through: week.from, schedule: { ...statement.terms[0].schedule,
    signedSchedule: { effectiveFrom: '2026-10-01', routes: [{route:'301'}] } } },
    { from: '2026-11-17', through: '2026-11-29', schedule: { ...statement.terms[0].schedule,
      signedSchedule: { effectiveFrom: '2026-11-17', routes: [{route:'302'}] } } }];
  const current = { ...statement, status, terms, calculation: { ...statement.calculation, version: 17,
    additionalServicePolicy: 'div13_incentive_windows_v2', tui: { rows } } };
  const {rerender}=render(<StatementDocument statement={current} />);
  const section=screen.getByText('Daily TUI hours').parentElement;
  expect([...section.querySelectorAll('tbody tr th')].map(th=>th.textContent)).toEqual(['Nov 16, 2026','Nov 17, 2026','Nov 25, 2026']);
  expect(section).toHaveTextContent('11 h 46 min excluded from TUI');
  expect(section).toHaveTextContent('Schedule A adds route 302 on Nov 17, 2026.');
  expect(rows[2]).toBe(additional);
  rerender(<StatementDocument statement={{...current,terms:statement.terms}} />);
  expect(section).not.toHaveTextContent('Schedule A adds route');
  rerender(<StatementDocument statement={{...current,calculation:{...current.calculation,additionalServicePolicy:'div13_core_first_v1'}}} />);
  expect(section).not.toHaveTextContent('excluded from TUI');
});
