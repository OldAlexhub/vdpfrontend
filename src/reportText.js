// Apply current display terminology without rewriting stored report evidence.
export const reportText = value => String(value ?? '')
  .replace(/\battendance\b/gi, 'service hours')
  .replace(/\brevenue[ -]hour(s?)\b/gi, (match, plural) => `${match[0] === 'R' ? 'System' : 'system'} utilization hour${plural.toLowerCase()}`);
