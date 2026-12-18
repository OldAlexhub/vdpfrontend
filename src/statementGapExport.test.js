import { statementGapRows, statementGapWorkbook } from './statementGapExport';

const statement = {
  id: 'saved-1', version: 4, division: { code: 'DIV_13' }, payee: { name: 'Example Transit' },
  cycle: { startDate: '2026-11-16', endDate: '2026-11-29' },
  operators: [{ id: 'a', name: 'Operator A' }, { id: 'b', name: 'Operator B' }], weekly: [],
  calculation: { tui: { rows: [{ date: '2026-11-16', operatorId: 'a', route: '301', dutyId: 'd1', timezone: 'America/Chicago',
    actualStartAt: '2026-11-16T12:00:00Z', actualEndAt: null, scheduledStartTime: '06:00', scheduledEndTime: '18:00' }] } },
};
const duty = { date: '2026-11-16', operatorId: 'a', route: '301', dutyId: 'd1' };
test('the discrepancy export uses the amended value as signed hours on older snapshots', () => {
  const book = statementGapWorkbook(statement, [{ code: 'compass_hours_discrepancy', records: [{
    date: '2026-11-23', signedHours: 275, enteredHours: 242.5, compassHours: 237.5, contractedHours: 237.5, differenceHours: 5,
  }] }]);
  const headers = book.data[1].map(cell => cell.value);
  expect(headers).not.toContain('Entered hours');
  expect(['Signed hours', 'Compass Monday hours', 'Applied hours', 'Hours difference']
    .map(label => book.data[2][headers.indexOf(label)].value)).toEqual([242.5, 237.5, 237.5, 5]);
});
const gaps = [
  { code: 'tui_attendance', records: [{ ...duty, reason: 'Actual logout time missing or invalid.' }] },
  { code: 'trip_mileage', records: [{ ...duty, tripId: '001', miles: null, reason: 'Mileage is not supplied for this completed trip.' }] },
  { code: 'financial_review', records: [{ date: '2026-11-17', reference: '=1+1', amountCents: 0, field: 'Adjustment', reason: 'Provider match is unresolved.' }] },
];

test('exports only recorded gaps, retaining known clocks, zero amounts and exact references', () => {
  const before = JSON.stringify(statement);
  const rows = statementGapRows(statement, gaps);
  expect(rows).toHaveLength(3);
  expect(rows[0]).toMatchObject({ operator: 'Operator A', scheduledStart: '06:00', pullout: '2026-11-16T12:00:00Z', miles: null });
  const clock = rows.find(row => !row.trip && row.duty === 'd1');
  expect([...clock.missing]).toEqual(['pullin']);
  expect([...clock.highlights]).not.toContain('pullout');
  expect(rows.find(row => row.trip === '001').missing.has('miles')).toBe(true);
  expect(rows.find(row => row.transaction === '=1+1').amount).toBe(0);
  expect(JSON.stringify(statement)).toBe(before);
});

test('Pivit import gaps retain the known clock and identify the unimported clock accurately', () => {
  const book = statementGapWorkbook(statement, [{ code: 'tui_attendance', records: [{ ...duty, issueKind: 'pivit_timing_import',
    reason: 'Pull-in time is absent from the imported Pivit duty.' }] }]);
  const headers = book.data[1].map(cell => cell.value), row = book.data[2];
  expect(row[headers.indexOf('Pull-in')]).toMatchObject({ value: 'Not imported', backgroundColor: '#F8B619' });
  expect(row[headers.indexOf('Pullout')].value.toISOString()).toBe('2026-11-16T06:00:00.000Z');
});

test('never takes another operator or an ambiguous duty clock; explicit missing cells stay missing', () => {
  const other = { ...statement, calculation: { tui: { rows: [
    ...statement.calculation.tui.rows, { ...statement.calculation.tui.rows[0], actualEndAt: '2026-11-17T00:00:00Z' },
  ] } } };
  expect(statementGapRows(other, [{ code: 'tui_attendance', records: [{ ...duty, reason: 'Actual login and logout times missing.' }] }])[0].pullout).toBeNull();
  expect(statementGapRows(statement, [{ code: 'tui_attendance', records: [{ ...duty, operatorId: 'b', reason: 'Actual logout time missing.' }] }])[0].pullout).toBeNull();
  expect(statementGapRows(statement, [{ code: 'tui_attendance', records: [{ ...duty, actualStartAt: null, reason: 'Actual login time missing.' }] }])[0].pullout).toBeNull();
});

test('workbook has highlighted missing cells, typed local dates and literal text without formula execution', () => {
  const book = statementGapWorkbook(statement, gaps);
  const headers = book.data[1].map(cell => cell.value);
  const cell = (row, label) => row[headers.indexOf(label)];
  const clockRow = book.data.slice(2).find(row => cell(row, 'Needs attention').value === 'Pull-in');
  expect(cell(clockRow, 'Pull-in')).toMatchObject({ value: 'Missing', backgroundColor: '#F8B619' });
  expect(cell(clockRow, 'Pullout').value.toISOString()).toBe('2026-11-16T06:00:00.000Z');
  expect(cell(clockRow, 'Pullout').backgroundColor).toBeUndefined();
  const moneyRow = book.data.slice(2).find(row => cell(row, 'Transaction').value === '=1+1');
  expect(cell(moneyRow, 'Transaction').type).toBe(String);
  expect(cell(moneyRow, 'Amount (USD)')).toMatchObject({ value: 0, type: Number });
  expect(book.options.stickyRowsCount).toBe(2);
  expect(book.fileName).toContain('v4_items.xlsx');
  expect(JSON.stringify(book)).not.toMatch(/source|attendance/i);
});

test('combines repeated records but preserves distinct trips, conflicts, known zero mileage and period gaps', () => {
  const records = [{ ...duty, tripId: '001', miles: 0, reason: 'Trip identity conflicts.' }, { ...duty, tripId: '002', miles: 5, reason: 'Trip identity conflicts.' }];
  const rows = statementGapRows(statement, [{ code: 'trip_mileage', records: [...records, records[0]] }, { code: 'contract_core', message: 'Weekly hours are not entered.' }]);
  expect(rows).toHaveLength(3);
  expect(rows.find(row => row.trip === '001').missing.has('miles')).toBe(false);
  expect(rows.find(row => row.fields.has('Weekly hours are not entered.'))).toMatchObject({ date: '2026-11-16', through: '2026-11-29', route: null });
});

test('unmatched financial entries retain amounts and distinguish an unconfirmed match from missing data', () => {
  const rows = statementGapRows(statement, [{ code: 'financial_review', records: [{ reference: 'toll-1', unconfirmedOperator: true, amountCents: 153, reason: 'No confirmed driver match.' }] },
    { code: 'financial_ownership', records: [{ date: '2026-11-18', reference: 'bonus-1', amountCents: 5000, reason: 'Historical provider is unresolved.' }] }]);
  const toll = rows.find(row => row.transaction === 'toll-1');
  expect(toll).toMatchObject({ date: null, operator: 'Unconfirmed', amount: 1.53 });
  expect(toll.highlights.has('operator')).toBe(true);
  expect(toll.missing.has('operator')).toBe(false);
  expect(rows.find(row => row.transaction === 'bonus-1').fields.has('Provider match')).toBe(true);
});
