import { render, screen } from '@testing-library/react';
import StatementAdjustments from './StatementAdjustments';

const props = { date: value => value, money: value => `$${(value / 100).toFixed(2)}`, adjustments: [], financial: { status: 'available' } };

test('Division 13 separates matched toll expenses by week and excludes unresolved amounts', () => {
  const weekly = [{ from: '2026-11-16', to: '2026-11-22' }, { from: '2026-11-23', to: '2026-11-29' }];
  const toll = { category: 'tolls', treatment: 'expense', date: '2026-11-16', amountCents: 155 };
  render(<StatementAdjustments {...props} divisionCode="DIV_13" weekly={weekly}
    adjustments={[{ ...toll, id: 'debit' }, { ...toll, id: 'credit', amountCents: -20 }]}
    financial={{ status: 'available', tollCoverage: { status: 'partial' }, reviewRecords: [{ ...toll, date: '2026-11-24', id: 'review' }] }} />);
  const summary = screen.getByLabelText('Weekly toll expenses');
  expect(summary).toHaveTextContent('do not reduce the subtotal');
  expect(summary).toHaveTextContent('2026-11-16 – 2026-11-22 · 2 matched · $1.35');
  expect(summary).toHaveTextContent('2026-11-23 – 2026-11-29 · No matched tolls · 1 unresolved · Partial coverage');
  expect(summary).not.toHaveTextContent('$0.00');
});

test('a reported deduction with unresolved ownership remains visible with its amount and exact problem', () => {
  render(<StatementAdjustments {...props} financial={{ status: 'available', ownershipRecords: [{ id: 'recoupment', date: '2026-11-29', operatorName: 'Lyman Glymph', type: 'Recoupment', treatment: 'deduction', amountCents: 25000, reason: 'No dated provider assignment could be confirmed for this adjustment date.' }] }} />);
  expect(screen.getByText('Lyman Glymph')).toBeInTheDocument();
  expect(screen.getByText('$250.00')).toBeInTheDocument();
  expect(screen.getByText('2026-11-29')).toBeInTheDocument();
  expect(screen.getByText(/Excluded.*provider match unresolved/)).toBeInTheDocument();
  expect(screen.queryByText(/No adjustments reported/)).not.toBeInTheDocument();
});

test('empty adjustments distinguish no records, unresolved records and a failed read', () => {
  const { rerender } = render(<StatementAdjustments {...props} />);
  expect(screen.getByText('No adjustments reported for this period.')).toBeInTheDocument();
  rerender(<StatementAdjustments {...props} financial={{ status: 'available', sourceReview: 4 }} />);
  expect(screen.getByText('4 adjustments need resolution. See Items to resolve.')).toBeInTheDocument();
  rerender(<StatementAdjustments {...props} financial={{ status: 'unavailable' }} />);
  expect(screen.getByText('Financial adjustments are temporarily unavailable.')).toBeInTheDocument();
});

test('daily tolls retain the reported amount and transaction while driver matching is unresolved', () => {
  render(<StatementAdjustments {...props} financial={{ status: 'available', reviewRecords: [{ id: 'sunpass:524', reference: '524', date: '2026-11-24', operatorName: 'Candidate Driver', unconfirmedOperator: true, vehicleNames: '4593', type: 'Toll transaction', treatment: 'expense', amountCents: 153, description: 'Mainline plaza', reason: 'No confirmed driver and trip-time match.' }] }} />);
  expect(screen.getByText('$1.53')).toBeInTheDocument();
  expect(screen.getByText('524')).toBeInTheDocument();
  expect(screen.getByText('Vehicle 4593')).toBeInTheDocument();
  expect(screen.getByText('Unconfirmed')).toBeInTheDocument();
  expect(screen.queryByText('Candidate Driver')).not.toBeInTheDocument();
  expect(screen.getByText(/matching unresolved/)).toBeInTheDocument();
});

test('Division 13 adjustments show dates, vehicles and amounts without raw plaza notes or matching explanations', () => {
  render(<StatementAdjustments {...props} divisionCode="DIV_13" adjustments={[{ id: 'sunpass:524', reference: '524', date: '2026-11-24', vehicleNames: '4593', category: 'tolls', type: 'Toll', treatment: 'expense', amountCents: 153, description: 'SH71 Direct Connector Entry' }]}
    financial={{ status: 'available', reviewRecords: [{ id: 'unresolved', date: '2026-11-25', type: 'Bonus', amountCents: 1000, reason: 'A long matching explanation.' }] }} />);
  expect(screen.getByText('$1.53')).toBeInTheDocument();
  expect(screen.getByText('Vehicle 4593')).toBeInTheDocument();
  expect(screen.getByText('2026-11-24')).toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: 'Note' })).not.toBeInTheDocument();
  expect(screen.queryByText(/SH71|long matching explanation|524/)).not.toBeInTheDocument();
  expect(screen.getByText('Unresolved')).toBeInTheDocument();
});
