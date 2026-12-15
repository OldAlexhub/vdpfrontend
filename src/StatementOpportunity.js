import React from 'react';

const hours = value => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
export default function StatementOpportunity({ statement, money, date }) {
  const { calculation, weekly, terms = [] } = statement;
  if (!calculation?.tui) return null;
  const maximum = calculation.maximumTopUpCents, earned = calculation.earnedIncentiveCents;
  const complete = calculation.incentiveComplete === true;
  const remaining = Number.isSafeInteger(maximum) && Number.isSafeInteger(earned) && complete ? Math.max(0, maximum - earned) : null;
  return <section className="statement-section statement-opportunity"><h4>Your TUI and earning opportunity</h4>
    {weekly.filter(week => week.tui?.records > 0).map(week => {
      const thresholds = [...new Set(terms.filter(term => term.from <= week.to && term.through >= week.from && term.schedule?.tui?.enabled !== false)
        .flatMap(term => term.schedule?.tui?.tiers?.map(tier => tier.minPercent) || []))].sort((a, b) => a - b);
      const known = Number.isFinite(week.attainment) && week.contractedHours > 0;
      const next = known ? thresholds.filter(value => value > week.attainment * 100 + 1e-8) : [];
      return <p key={week.from}><strong>Week of {date(week.from)}:</strong> {known
        ? `${hours(week.attainment * 100)}% TUI. ${next.length ? next.map(value => `${hours(Math.max(0, week.contractedHours * value / 100 - week.tui.hours))} more qualifying hours would have reached the ${value}% tier.`).join(' ') : thresholds.length ? 'You reached the highest applicable tier.' : 'Base rates apply.'}`
        : 'TUI is pending until the required service hours and contract information are complete.'}</p>;
    })}
    {remaining > 0 ? <p>The highest applicable tier on these same completed trips would add <strong>{money(remaining)}</strong> to trip income, before credits and deductions. Discuss future earning opportunities with your Network Success Manager.</p>
      : remaining === 0 ? <p>You have earned the maximum available TUI increase on these completed trips.</p>
        : <p>The earning opportunity will be confirmed when the missing TUI inputs are resolved.</p>}
  </section>;
}
