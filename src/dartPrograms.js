export const dartServices = { DIV_3: 'ADA', DIV_3GL: 'GoLink' };

// Group only the two programs returned by the staff member's directory.
// Requests always use the selected program's original division ID.
export function divisionChoices(divisions) {
  const programs = Object.keys(dartServices).map(code =>
    divisions.find(row => row.code === code && row.serviceType === 'standard'));
  const [ada, goLink] = programs;
  if (!ada || !goLink) return divisions;
  const combined = { ...ada, name: 'Division 3 - ADA & GoLink', active: ada.active || goLink.active, programs };
  return divisions.filter(row => row !== goLink).map(row => row === ada ? combined : row);
}

// Keep each service's amounts and action targets intact. A warehouse link
// alone never adds a row for a program without service in this cycle.
export function groupDartRows(rows, verified) {
  const groups = new Map();
  for (const row of rows) {
    if (row.payee.type === 'provider' && verified.has(row.payee.id)) {
      if (!groups.has(row.payee.id)) groups.set(row.payee.id, []);
      groups.get(row.payee.id).push(row);
    }
  }
  return rows.flatMap(row => {
    const pair = row.payee.type === 'provider' && groups.get(row.payee.id);
    if (pair?.length !== 2 || !!pair[0].companion === !!pair[1].companion) return [row];
    if (row !== pair[0]) return [];
    return [{ ...pair[0], paired: true }, { ...pair[1], continuation: true }];
  });
}
