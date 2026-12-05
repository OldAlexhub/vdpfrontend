export function payScheduleFixture(year = 2026) {
  const first = year === 2026
    ? { id: 'VDP-2025-12-01', startDate: '2025-12-01', endDate: '2025-12-14', submissionCloseDate: '2025-12-29', remittanceDate: '2026-01-02' }
    : { id: 'VDP-2026-11-30', startDate: '2026-11-30', endDate: '2026-12-13', submissionCloseDate: '2026-12-28', remittanceDate: '2027-01-01' };
  return {
    year,
    policy: { scope: 'all_divisions', cycleDays: 14, holidayAdjustment: 'none' },
    cycles: [first, { id: 'VDP-2026-12-28', startDate: '2026-12-28', endDate: '2027-01-10', submissionCloseDate: '2027-01-25', remittanceDate: '2027-01-29' }],
    asOf: '2026-12-03',
    summary: { currentServiceCycle: null, nextRemittance: null },
    firstYear: 2026,
    lastYear: 2100,
  };
}
