import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import StatementGaps from './StatementGaps';
import { downloadStatementGaps } from './statementGapExport';

jest.mock('./statementGapExport', () => ({ downloadStatementGaps: jest.fn() }));
const statement = { id: 'saved-2', version: 2, division: { code: 'DIV_13' } };
const gaps = [{ code: 'trip_mileage', records: Array.from({ length: 100 }, (_, i) => ({ tripId: `trip-${i}`, route: '301', reason: 'Missing mileage.' })) }];
beforeEach(() => jest.clearAllMocks());

test('Division 13 renders one download card without route errors, tables, search or record counts', async () => {
  downloadStatementGaps.mockResolvedValue();
  render(<StatementGaps statement={statement} gaps={gaps} />);
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  expect(screen.queryByText(/Missing mileage|trip-1|100/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Download Excel' }));
  await waitFor(() => expect(downloadStatementGaps).toHaveBeenCalledWith(statement, gaps));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Download Excel' })).toBeEnabled());
});

test('download waits for the selected snapshot and permits retry after an export failure', async () => {
  const { rerender } = render(<StatementGaps divisionCode="DIV_13" gaps={gaps} />);
  expect(screen.getByRole('button', { name: 'Download Excel' })).toBeDisabled();
  rerender(<StatementGaps divisionCode="DIV_13" statement={statement} gaps={gaps} />);
  downloadStatementGaps.mockRejectedValueOnce(new Error('fixture failure'));
  fireEvent.click(screen.getByRole('button', { name: 'Download Excel' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Please try again');
  downloadStatementGaps.mockResolvedValueOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Download Excel' }));
  await waitFor(() => expect(downloadStatementGaps).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('no compact card appears when this version has no gaps', () => {
  render(<StatementGaps statement={statement} gaps={[]} />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
