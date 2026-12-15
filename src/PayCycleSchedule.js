import { useEffect, useState } from 'react';
import { api } from './api';
import { documentUrl } from './documents';
import { Icon } from './ui';
import './PayCycleSchedule.css';

const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });
const formatDate = (date) => dateFormat.format(new Date(date + 'T00:00:00Z'));
const formatWeekday = (date) => dayFormat.format(new Date(date + 'T00:00:00Z'));

function ScheduleDate({ value }) {
  return <time dateTime={value}><span>{formatDate(value)}</span><small>{formatWeekday(value)}</small></time>;
}

export default function PayCycleSchedule({ onSessionExpired, headingLevel = 2 }) {
  const [requestedYear, setRequestedYear] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  const current = schedule && (requestedYear === null || schedule.year === requestedYear) ? schedule : null;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');
    api('/staff/pay-cycles' + (requestedYear === null ? '' : '?year=' + requestedYear), { signal: controller.signal })
      .then((result) => {
        if (!Array.isArray(result.cycles) || result.policy?.scope !== 'all_divisions') throw new Error('The shared payment calendar is unavailable.');
        if (active) setSchedule(result);
      })
      .catch((failure) => {
        if (!active || failure.name === 'AbortError') return;
        if (failure.status === 401) onSessionExpired();
        else setError(failure.message);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [requestedYear, attempt, onSessionExpired]);

  const displayedYear = requestedYear ?? schedule?.year;
  const nextRemittance = current?.summary?.nextRemittance;
  const serviceCycle = current?.summary?.currentServiceCycle;
  const selectedRow = nextRemittance?.id;

  return <section className="pay-calendar" aria-label="Shared vendor payment calendar">
    <div className="pay-calendar-heading">
      <div><div className="section-kicker">ONE SCHEDULE. EVERY DIVISION.</div><Heading>Vendor payment cycles</Heading><p>Service dates, submission deadlines, and scheduled remittances.</p></div>
      <span className="pay-scope-badge"><Icon name="divisions" width="16" height="16" />All divisions</span>
    </div>

    <div className="pay-rule-strip" aria-label="Shared payment cycle rules">
      <div><span className="pay-rule-number">14</span><span><strong>Days of service</strong><small>Monday through Sunday, every two weeks</small></span></div>
      <div><span className="pay-rule-number">15</span><span><strong>Days after cycle end</strong><small>Supporting information and corrections due</small></span></div>
      <div><span className="pay-rule-number">4</span><span><strong>Days after submissions close</strong><small>Friday remittance by direct deposit</small></span></div>
    </div>

    <div className="pay-calendar-toolbar">
      <div><h3>{displayedYear ? displayedYear + ' payment calendar' : 'Payment calendar'}</h3><p>{current ? current.cycles.length + ' cycles, including dates that cross into adjacent years.' : 'Generated automatically from the shared schedule.'}</p></div>
      <div className="pay-calendar-actions">
        {schedule && <div className="pay-year-control"><label htmlFor="pay-schedule-year">Year</label><select id="pay-schedule-year" value={displayedYear} onChange={(event) => setRequestedYear(Number(event.target.value))}>{Array.from({ length: schedule.lastYear - schedule.firstYear + 1 }, (_, index) => schedule.firstYear + index).map((year) => <option value={year} key={year}>{year}</option>)}</select></div>}
        <a className="pay-source-link" href={documentUrl('/staff/pay-cycles/source')} target="_blank" rel="noreferrer"><Icon name="document" width="17" height="17" />2026 source schedule</a>
      </div>
    </div>

    {loading && <div className="pay-loading" role="status"><Icon name="calendar" width="26" height="26" /><span>Loading payment cycles...</span></div>}
    {error && !loading && <div className="directory-error" role="alert"><div><strong>Payment calendar unavailable</strong><p>{error}</p></div><button onClick={() => setAttempt((value) => value + 1)}>Try again</button></div>}
    {current && !loading && !error && <>
      <div className="pay-highlights">
        <div className="pay-next-remittance"><span className="pay-highlight-label">{nextRemittance ? 'NEXT SCHEDULED REMITTANCE' : 'SCHEDULED REMITTANCES'}</span><strong>{nextRemittance ? formatDate(nextRemittance.remittanceDate) : 'All dates in this view have passed'}</strong><span>{nextRemittance ? 'For service ' + formatDate(nextRemittance.startDate) + ' - ' + formatDate(nextRemittance.endDate) : 'This calendar records scheduled dates, not payment status.'}</span></div>
        <div><span className="pay-highlight-label">{serviceCycle ? 'CURRENT SERVICE CYCLE' : 'SHARED CALENDAR'}</span><strong>{serviceCycle ? formatDate(serviceCycle.startDate) + ' - ' + formatDate(serviceCycle.endDate) : 'The same dates for every division'}</strong><span>{serviceCycle ? 'Submissions close ' + formatDate(serviceCycle.submissionCloseDate) : 'New divisions automatically follow this schedule.'}</span></div>
      </div>

      <p className="pay-scroll-hint">Scroll horizontally to see all four dates.</p>
      <div className="pay-table-scroll" role="region" aria-label={current.year + ' payment cycle dates'} tabIndex={0}>
        <table className="pay-table">
          <caption className="sr-only">{current.year} annual vendor payment cycles. All divisions follow the same dates.</caption>
          <thead><tr><th scope="col">Start of cycle</th><th scope="col">End of cycle</th><th scope="col">Closed for submission</th><th scope="col">VDP remittance (pay) date</th></tr></thead>
          <tbody>{current.cycles.map((cycle) => <tr key={cycle.id} className={cycle.id === selectedRow ? 'pay-next-row' : ''}>
            <td><ScheduleDate value={cycle.startDate} /></td><td><ScheduleDate value={cycle.endDate} /></td><td><ScheduleDate value={cycle.submissionCloseDate} /></td><td><ScheduleDate value={cycle.remittanceDate} />{cycle.id === selectedRow && <span className="pay-next-label">Next scheduled</span>}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="pay-calendar-footnote"><p><strong>{current.year === 2026 ? '2026 source schedule' : 'Generated from the shared rule'}</strong> · Dates continue every 14 days, including across calendar years.</p><p>Dates follow the schedule exactly, without holiday adjustments. Remittance is by direct deposit only.</p></div>
      <details className="pay-definitions"><summary>What the dates mean</summary><dl><div><dt>Start / end of cycle</dt><dd>The first and last service dates included in the cycle.</dd></div><div><dt>Closed for submission</dt><dd>All supporting information and corrections for the cycle must be submitted by this date. The source schedule does not specify a cutoff time.</dd></div><div><dt>VDP remittance (pay) date</dt><dd>The scheduled direct-deposit date. A date on this calendar does not confirm that a payment has been sent.</dd></div></dl></details>
    </>}
  </section>;
}
