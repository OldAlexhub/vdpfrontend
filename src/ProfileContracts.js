import ContractBadge from './ContractBadge';
import { useEffect, useState } from 'react';
import { api } from './api';
import EngineVersions from './EngineVersions';
import ContractHoursAmendments from './ContractHoursAmendments';
import { ContractCoreSummary } from './ContractCoreSettings';
import './CalculationEngine.css';
import './ProfileContracts.css';
import { usePermissions } from './Permissions';

export default function ProfileContracts(props) { const can = usePermissions(); return can('contracts.view') ? <ProfileContractEditor {...props} /> : null; }
function ProfileContractEditor({ division, kind, id, ownerKey = '', onSessionExpired, onSaved }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  const [owner, setOwner] = useState(ownerKey), [on, setOn] = useState(''), [date, setDate] = useState(''), [scheduleId, setScheduleId] = useState(''), [tab, setTab] = useState('schedules');
  useEffect(() => {
    const controller = new AbortController(); setError('');
    setData(null);
    const query = new URLSearchParams({ ...(owner ? { owner } : {}), ...(on ? { on } : {}) });
    api(`/staff/divisions/${encodeURIComponent(division.id)}/profiles/${kind}/${encodeURIComponent(id)}/contracts?${query}`, { signal: controller.signal }).then((value) => {
      if (!controller.signal.aborted) setData(value);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      if (failure.status === 401) onSessionExpired(); else setError(failure.message);
    });
    return () => controller.abort();
  }, [division.id, kind, id, owner, on, revision, onSessionExpired]);
  const view = data?.view;
  const signedHours = data?.comparison?.signedHours ?? data?.hoursAmendments?.current?.weeklyHours ?? data?.signedSchedule?.weeklyHours;
  const selectedId = scheduleId || view?.activeEngineId || (view?.schedules.length === 1 ? view.schedules[0].id : '');
  const schedule = view?.schedules.find((row) => row.id === selectedId);
  const document = tab === 'schedules' ? schedule : view?.agreements.find((row) => row.id === schedule?.agreementId);
  function saved(effectiveFrom) { setOn(effectiveFrom); setDate(effectiveFrom); setRevision((value) => value + 1); onSaved?.(); }
  return <section className="profile-contracts" aria-label="Profile contracts">
    <div className="profile-contract-heading"><h3>Schedule A & service agreement</h3><ContractBadge status={data?.status} /></div>
    {error ? <p className="form-error" role="alert">{error} <button onClick={() => setRevision((value) => value + 1)}>Try again</button></p> : !data ? <p role="status">Loading contract settings…</p> : data.group ? <p>This Big Star division record groups independent operators. Enter each operator’s Schedule A and service agreement on their profile. Each receives an individual statement.</p> : !data.owner ? <p>A provider assignment is needed before entering contract terms.</p> : <>
      <p className="profile-contract-owner">{data.owner.type === 'operator' ? `Individual contract and statement for ${data.owner.name}.` : `Provider contract: ${data.owner.name}. Operators use these terms.`}</p>
      {data.compassWeek && <section className="contract-hours-amendments" aria-label="Compass Monday comparison">
        <h4>Compass Monday target and signed reference</h4>
        {Number.isFinite(signedHours) && <p>Signed hours · {signedHours} per week</p>}
        {data.signedSchedule ? <details><summary>Original Schedule A · {data.signedSchedule.effectiveFrom}</summary>
          <ContractCoreSummary value={data.signedSchedule} /></details> : <p>No reviewed signed Schedule A covers the selected date.</p>}
        <p>Compass week of {data.compassWeek.from} · {data.comparison?.status === 'awaiting_assignment'
          ? 'Awaiting Compass assignment. You can save the profile now.'
          : Number.isFinite(data.compassWeek.hours) ? `${data.compassWeek.hours} hours from Compass${data.compassWeek.breakRule ? ` after ${data.compassWeek.breakRule.minutes} min lunch per scheduled duty` : ''}` : data.compassWeek.reason}</p>
        {data.comparison?.status === 'different' && <p className="form-error" role="status">Hours differ · {signedHours} signed, {data.comparison.hours} assigned in Compass ({data.comparison.differenceHours > 0 ? '+' : ''}{data.comparison.differenceHours} hours). Check the assignment and profile.</p>}
        {data.comparison?.status === 'matching' && Number.isFinite(signedHours) && <p role="status">Signed hours match Compass.</p>}
      </section>}
      {data.hoursAmendments && <ContractHoursAmendments key={`${data.owner.key}:${revision}:${view.on}`} divisionId={division.id} divisionCode={division.code} providerId={data.owner.id} value={data.hoursAmendments} on={view.on} onSaved={saved} onSessionExpired={onSessionExpired} />}
      {data.status?.code === 'not_required' && <p>No operations yet. Contract fields can be prepared in advance.</p>}
      {data.owners.length > 1 && <label>Contract owner<select value={data.owner.key} onChange={(event) => { setOwner(event.target.value); setScheduleId(''); }}>
        {data.owners.map((row) => <option key={row.key} value={row.key}>{row.name} · {row.type === 'operator' ? 'Individual operations' : 'Provider terms'}</option>)}</select></label>}
      <div className="profile-contract-selectors">
        <label>Schedule A style<select value={selectedId} onChange={(event) => setScheduleId(event.target.value)}><option value="">Choose the applicable style</option>{view.schedules.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <details className="profile-contract-date"><summary>Review another date</summary><form onSubmit={(event) => { event.preventDefault(); setOn(date || view.on); }}><label>Contract date<input type="date" min="2026-01-01" max="2100-12-31" required value={date || view.on} onChange={(event) => setDate(event.target.value)} /></label><button>View date</button></form></details>
      </div>
      <div className="profile-contract-tabs" role="group" aria-label="Contract fields"><button aria-pressed={tab === 'schedules'} onClick={() => setTab('schedules')}>Schedule A</button><button aria-pressed={tab === 'agreements'} onClick={() => setTab('agreements')}>Service agreement</button></div>
      {document ? <EngineVersions key={`${document.id}:${data.owner.key}:${view.on}:${revision}`} document={document} kind={tab} divisionId={division.id} divisionCode={division.code} providerId={data.owner.type === 'provider' ? data.owner.id : null} operatorId={data.owner.type === 'operator' ? data.owner.id : null} today={view.today} on={view.on} onSaved={saved} onSessionExpired={onSessionExpired} fuelBenchmarks={view.fuelBenchmarks} lockStructure /> : <p>{view.schedules.length ? 'Choose a Schedule A style to enter the matching rates and agreement.' : 'Create a Schedule A style for this division in Calculation Engine first.'}</p>}
    </>}
  </section>;
}
