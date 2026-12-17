// Export only the selected snapshot. Never fetch newer data or combine payees.
import { reportText as clean } from './reportText';
const present = value => value !== null && value !== undefined && value !== '';
const numeric = value => Number.isFinite(value) ? value : null;
const clock = value => /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value || '');
const instant = value => typeof value === 'string' && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) && Number.isFinite(Date.parse(value));

function indexDuties(rows) {
  const index = new Map();
  for (const row of rows) {
    const key = `${row.date}:${row.operatorId}`;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(row);
  }
  return record => {
    if (!record.date || !record.operatorId || (!record.dutyId && !record.route)) return {};
    const matches = (index.get(`${record.date}:${record.operatorId}`) || []).filter(row =>
      record.dutyId ? row.dutyId === record.dutyId : row.route === record.route);
    return matches.length === 1 ? matches[0] : {};
  };
}

export function statementGapRows(statement, gaps = statement?.calculation?.gaps || []) {
  const dutyFor = indexDuties(statement?.calculation?.tui?.rows || []);
  const scheduleFor = indexDuties((statement?.weekly || []).flatMap(week => week.operationsSchedule?.rows || []));
  const names = new Map((statement?.operators || []).map(row => [row.id, row.name]));
  const rows = new Map();
  for (const gap of gaps) for (const record of gap.records?.length ? gap.records : [{}]) {
    const duty = dutyFor(record), schedule = scheduleFor(record);
    const specificRecord = record.tripId || record.dutyId || record.reference || record.route;
    const row = {
      date: record.date || (!specificRecord ? statement?.cycle?.startDate : null) || null,
      through: record.through || (!record.date && !specificRecord ? statement?.cycle?.endDate : null),
      operator: record.unconfirmedOperator ? record.operatorName ? `${record.operatorName} (unconfirmed)` : null : record.operatorName || names.get(record.operatorId) || null,
      route: record.route || null, trip: record.tripId || null, duty: record.dutyId || null,
      transaction: record.reference || null, vehicle: record.vehicleNames || null,
      scheduledStart: Object.hasOwn(record, 'scheduledStartTime') ? record.scheduledStartTime : duty.scheduledStartTime ?? schedule.startTime ?? null,
      scheduledEnd: Object.hasOwn(record, 'scheduledEndTime') ? record.scheduledEndTime : duty.scheduledEndTime ?? schedule.endTime ?? null,
      pullout: Object.hasOwn(record, 'actualStartAt') ? record.actualStartAt : duty.actualStartAt ?? null,
      pullin: Object.hasOwn(record, 'actualEndAt') ? record.actualEndAt : duty.actualEndAt ?? null,
      timezone: record.timezone ?? duty.timezone ?? null,
      miles: numeric(record.miles), expectedTrips: numeric(record.expectedTrips), matchedTrips: numeric(record.matchedTrips),
      amount: Number.isSafeInteger(record.amountCents) ? record.amountCents / 100 : null,
      treatment: record.treatment || null,
      signedHours: numeric(record.signedHours), enteredHours: numeric(record.enteredHours), compassHours: numeric(record.compassHours),
      contractedHours: numeric(record.contractedHours), differenceHours: numeric(record.differenceHours), correctionReason: record.correctionReason || null,
      importPending: record.issueKind === 'pivit_timing_import',
      fields: new Set(), details: new Set([clean(record.reason || gap.message)]), highlights: new Set(), missing: new Set(),
    };
    const mark = (key, label, missing) => {
      row.fields.add(label); row.highlights.add(key);
      if (missing) row.missing.add(key);
    };
    if (gap.code === 'tui_attendance') {
      const reason = record.reason || gap.message || '';
      if (/actual|login|logout|pullout|pull-in|timing/i.test(reason)) {
        if (!instant(row.pullout)) mark('pullout', 'Pullout', !present(row.pullout));
        if (!instant(row.pullin)) mark('pullin', 'Pull-in', !present(row.pullin));
        if (/not after login|exceeds two days|does not establish|planned shift/i.test(reason)) {
          mark('pullout', 'Pullout', !present(row.pullout)); mark('pullin', 'Pull-in', !present(row.pullin));
        }
      }
      if (/scheduled window|timezone/i.test(reason)) {
        if (!clock(row.scheduledStart)) mark('scheduledStart', 'Scheduled start', !present(row.scheduledStart));
        if (!clock(row.scheduledEnd)) mark('scheduledEnd', 'Scheduled end', !present(row.scheduledEnd));
        if (!row.timezone) mark('timezone', 'Time zone', true);
      }
    }
    if (gap.code === 'trip_mileage' && record.field !== 'Trip list' && record.tripId) mark('miles', 'Trip miles', !present(record.miles));
    if (record.field === 'Trip list') mark('matchedTrips', 'Matched trips', !present(record.matchedTrips));
    if (gap.code === 'operator_assignment') mark('operator', 'Operator', !row.operator);
    if (gap.code === 'financial_ownership') row.fields.add('Provider match');
    if (gap.code === 'compass_hours_discrepancy') mark('differenceHours', 'Contracted hours comparison', false);
    if (gap.code === 'financial_review' && record.unconfirmedOperator) {
      row.operator ||= 'Unconfirmed';
      mark('operator', 'Operator match', false);
    }
    if (!row.fields.size) row.fields.add(clean(record.field || gap.message || 'Statement data'));
    // Combine repeated issues for one exact record, retaining all reasons and values.
    // Different observed values stay separate; they may represent a real conflict.
    const key = JSON.stringify([record.operatorId, record.providerId, ...Object.entries(row).filter(([, value]) => !(value instanceof Set))]);
    const previous = rows.get(key);
    if (previous) for (const field of ['fields', 'details', 'highlights', 'missing']) for (const value of row[field]) previous[field].add(value);
    else rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.operator).localeCompare(String(b.operator)) || String(a.route).localeCompare(String(b.route)) || String(a.trip || a.transaction || a.duty).localeCompare(String(b.trip || b.transaction || b.duty)));
}

const columns = [
  ['date', 'Date', 13, 'date'], ['through', 'Through', 13, 'date'], ['operator', 'Operator', 26], ['route', 'Route', 12],
  ['trip', 'Trip ID', 24], ['duty', 'Duty ID', 26], ['transaction', 'Transaction', 24],
  ['fields', 'Needs attention', 28], ['details', 'Details', 65],
  ['scheduledStart', 'Scheduled start', 18], ['scheduledEnd', 'Scheduled end', 18],
  ['pullout', 'Pullout', 23, 'instant'], ['pullin', 'Pull-in', 23, 'instant'], ['timezone', 'Time zone', 22],
  ['miles', 'Trip miles', 14, 'number'], ['expectedTrips', 'Reported trips', 17, 'number'], ['matchedTrips', 'Matched trips', 17, 'number'],
  ['vehicle', 'Vehicle', 20], ['amount', 'Amount (USD)', 18, 'money'], ['treatment', 'Treatment', 16],
  ['signedHours', 'Signed hours', 14, 'number'], ['enteredHours', 'Entered hours', 15, 'number'], ['compassHours', 'Compass Monday hours', 19, 'number'],
  ['contractedHours', 'Applied hours', 15, 'number'], ['differenceHours', 'Hours difference', 16, 'number'], ['correctionReason', 'Correction reason', 35],
];

function localInstant(value, timezone) {
  if (!instant(value) || !timezone) return value; // Retain the original offset when the zone is unknown.
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value)).map(part => [part.type, part.value]));
    return new Date(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);
  } catch { return value; }
}

export function statementGapWorkbook(statement, gaps) {
  const rows = statementGapRows(statement, gaps);
  const visible = columns.filter(([key]) => ['date', 'operator', 'route', 'fields', 'details'].includes(key) || rows.some(row => present(row[key]) || row.highlights.has(key)));
  const header = visible.map(([, label]) => ({ value: label, fontWeight: 'bold', backgroundColor: '#70408C', textColor: '#FFFFFF', wrap: true }));
  const data = rows.map(row => {
    const height = Math.max(32, ...visible.map(([key, , width]) => {
      const text = row[key] instanceof Set ? [...row[key]].join('\n') : String(row[key] ?? '');
      return text.split('\n').reduce((lines, part) => lines + Math.max(1, Math.ceil(part.length / (width - 3))), 0) * 16 + 8;
    }));
    return visible.map(([key, , , kind], index) => {
    let value = row[key];
    if (value instanceof Set) value = [...value].filter(Boolean).join('\n');
    if (row.missing.has(key)) value = row.importPending && ['pullout', 'pullin'].includes(key) ? 'Not imported' : 'Missing';
    else if (kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value || '')) value = new Date(value + 'T00:00:00Z');
    else if (kind === 'instant' && value) value = localInstant(value, row.timezone);
    const highlight = row.highlights.has(key) || key === 'fields';
    return { value: value ?? null, type: value instanceof Date ? Date : typeof value === 'number' ? Number : String,
      ...(value instanceof Date ? { format: kind === 'date' ? 'mm/dd/yy' : 'mm/dd/yy hh:mm' } : typeof value === 'number' ? { format: kind === 'money' ? '$#,##0.00;($#,##0.00);$0.00' : '0.##' } : {}),
      wrap: true, alignVertical: 'top', ...(index === 0 ? { height } : {}), ...(highlight ? { backgroundColor: '#F8B619', textColor: '#000000' } : {}) };
    });
  });
  const payee = clean(statement.payee?.name || statement.provider?.name || 'VDP').replace(/[^a-z0-9 _-]/gi, '').trim().slice(0, 70);
  const version = statement.version ? `v${statement.version}` : 'preview';
  const title = `Division 13 - ${clean(statement.payee?.name || statement.provider?.name)} - ${statement.cycle?.startDate || ''} to ${statement.cycle?.endDate || ''} - ${version}`;
  return { data: [[{ value: title, columnSpan: visible.length, fontWeight: 'bold', height: 32, wrap: true }], header, ...data],
    options: { sheet: 'Items to resolve', columns: visible.map(([, , width]) => ({ width })), stickyRowsCount: 2, stickyColumnsCount: 1 },
    fileName: `Division-13_${payee}_${statement.cycle?.startDate || 'VDP'}_${version}_items.xlsx` };
}

export async function downloadStatementGaps(statement, gaps) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const workbook = statementGapWorkbook(statement, gaps);
  await writeExcelFile(workbook.data, { ...workbook.options, reviewRowCount: workbook.data.length }, { fontFamily: 'Calibri', fontSize: 11,
    features: [{ files: { transform: { 'xl/worksheets/sheet{id}.xml': {
      transform: (xml, options) => xml.includes('<autoFilter') ? xml : xml.replace('</sheetData>', `</sheetData><autoFilter ref="A2:${String.fromCharCode(64 + options.columns.length)}${options.reviewRowCount}"/>`),
    } } } }],
  }).toFile(workbook.fileName);
}
