import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import EngineVersions from './EngineVersions';
import StatementFuel from './StatementFuel';
import { statementDate, statementMoney } from './StatementDocument';

const benchmark = 'EMM_EPMR_PTE_SCA_DPG';
const fuel = { mode: 'mileage', benchmark, threshold: '4.600', comparison: 'gt', mpg: { sedan: 19, minivan: 17, mini_wav: 12, big_wav: 7 } };
const document = { id: 'engine', name: 'Division 5 fuel', tuiMode: 'non_tui', paymentBasis: 'trip', notes: [], rules: { model: 'trip', baseMiles: 5, flatMiles: 8 }, fuel,
  rates: [{ label: 'Trip core', amountCents: 2200, role: 'core', unit: 'trip' }], latestRevisionId: 'r1' };
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const sessionExpired = jest.fn(), saved = jest.fn();
function editor() { return render(<EngineVersions document={document} kind="schedules" divisionId="division" providerId="provider" today="2026-12-04" on="2026-12-04" onSaved={saved} onSessionExpired={sessionExpired} fuelBenchmarks={[{ id: benchmark, label: 'California regular gasoline' }]} />); }
beforeEach(() => { jest.clearAllMocks(); global.fetch = jest.fn(async (url) => response(url.includes('/fuel-prices?') ? { status: 'available', observations: [{ week: '2026-11-30', price: '5.274' }], url: 'https://www.eia.gov/' } : { effectiveFrom: '2026-12-04' })); });

test('fuel settings automatically show public prices and save a dated provider version', async () => {
  editor();
  expect(await screen.findByText('$5.274 / gallon')).toBeInTheDocument();
  expect(screen.getByLabelText('Fuel-price benchmark')).toHaveValue(benchmark);
  expect(screen.getByLabelText('Sedan MPG')).toHaveValue(19);
  fireEvent.change(screen.getByLabelText('Fuel threshold (USD / gallon)'), { target: { value: '4.750' } });
  fireEvent.change(screen.getByLabelText('Change note'), { target: { value: 'Provider fuel baseline change' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save provider version' }));
  await waitFor(() => expect(saved).toHaveBeenCalledWith('2026-12-04'));
  const post = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  const body = JSON.parse(post[1].body);
  expect(body).toMatchObject({ providerId: 'provider', expectedRevisionId: 'r1', effectiveFrom: '2026-12-04', terms: { fuel: { ...fuel, threshold: '4.750' } } });
  expect(document.fuel.threshold).toBe('4.600');
});

test('price outage is explicit and does not erase fillable settings', async () => {
  global.fetch = jest.fn(async () => response({ status: 'unavailable', observations: [] }));
  editor();
  expect(await screen.findByText('The public price feed is temporarily unavailable.')).toBeInTheDocument();
  expect(screen.getByLabelText('Fuel threshold (USD / gallon)')).toHaveValue('4.600');
  fireEvent.change(screen.getByLabelText('Fuel-price benchmark'), { target: { value: '' } });
  expect(screen.queryByText('Recent published prices')).not.toBeInTheDocument();
});

test('statement fuel distinguishes confirmed zero, calculated reimbursement and missing inputs', () => {
  const rows = [
    { week: '2026-11-16', operatorId: 'operator', threshold: '4.600', comparison: 'gt', quantity: 190, mpg: 19, mode: 'mileage', price: '5.387', amountCents: 787, reason: 'In-service miles / MPG', source: { label: 'California regular gasoline', url: 'https://www.eia.gov/' } },
    { week: '2026-11-23', operatorId: 'operator', threshold: '4.600', comparison: 'gt', quantity: null, amountCents: 0, reason: 'Below baseline' },
    { week: '2026-11-30', operatorId: 'operator', threshold: '4.600', comparison: 'gt', quantity: null, amountCents: null, reason: 'Mileage unavailable' },
  ];
  render(<StatementFuel fuel={{ rows }} operators={[{ id: 'operator', name: 'Example Operator' }]} statementDate={statementDate} statementMoney={statementMoney} />);
  const table = screen.getByRole('table');
  expect(within(table).getByText('$7.87')).toBeInTheDocument();
  expect(within(table).getByText('$0.00')).toBeInTheDocument();
  expect(within(table).getByText('Pending')).toBeInTheDocument();
  expect(within(table).getByText('$5.387 / gallon')).toBeInTheDocument();
  expect(within(table).getByText(/190 in-service miles/)).toBeInTheDocument();
});
