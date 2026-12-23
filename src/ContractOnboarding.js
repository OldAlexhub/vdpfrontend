import { useEffect, useState } from 'react';
import { api } from './api';
import ContractDocument from './ContractDocument';
import { usePermissions } from './Permissions';
import { contractDraft } from './EngineVersions';
import ProfileContractFields from './ProfileContractFields';
import ContractFields from './ContractFields';
import ContractTable, { ContractRow } from './ContractTable';
import { ContractSignature } from './ContractSigning';
import { corePayload } from './ContractCoreSettings';
import { tuiPayload } from './TuiSettings';

const label = value => ({ ready_to_prepare: 'Ready to prepare', awaiting_contractor: 'Awaiting signature', awaiting_countersign: 'Awaiting countersignature', completed: 'Completed', voided: 'Withdrawn', needs_review: 'Terms need review' }[value] || value);
const branchLabel = branch => branch === 'schedulea' ? 'Schedule A' : 'Service Agreement';
const failure = (error, onSessionExpired, setError) => error.status === 401 ? onSessionExpired() : setError(error.message);

export function ContractPreparation({ base, division, payee, today, onBack, onPrepared, onSessionExpired, onRouteCount }) {
  const [on, setOn] = useState(today), [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [person, setPerson] = useState({ company: payee.name, signerName: payee.signerName || (payee.type === 'operator' ? payee.name : ''), title: '', email: '', phone: payee.phone || '' });
  const [scheduleId, setScheduleId] = useState(''), [agreementId, setAgreementId] = useState(''), [drafts, setDrafts] = useState({}), [values, setValues] = useState({});
  useEffect(() => {
    const controller = new AbortController(); setData(null); setError('');
    api(`${base}/prepare?${new URLSearchParams({ payeeKey: payee.key, on })}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setData(result);
      onRouteCount?.(result.openRouteCount);
      setDrafts(Object.fromEntries([...result.view.schedules, ...result.view.agreements].map(document => [document.id, contractDraft(document, result.today, on)])));
    }).catch(error => { if (!controller.signal.aborted) failure(error, onSessionExpired, setError); });
    return () => controller.abort();
  }, [base, payee.key, on, onSessionExpired, optionsAttempt, onRouteCount]);
  const automaticField = field => {
    if (field.key === 'ada_hours_per_week') return division.code !== 'DIV_3GL';
    if (field.key === 'golink_hours_per_week') return division.code === 'DIV_3GL';
    if (field.key === 'contract_hours_per_week' || /^incentives\.\d+\.(number|days|start|end)$/.test(field.key)) return true;
    return schedule?.financeId === 'div7-extended' && /^rates\.(core_rate_guarantee|top_up_incentive|incentive_hourly_rate|bonus_rate)$/.test(field.key);
  };
  const schedules = data?.templates.filter(row => row.branch === 'schedulea' && row.status === 'ready' && data.view.schedules.some(item => item.id === row.financeId)) || [];
  const schedule = schedules.find(row => row.id === scheduleId) || schedules.find(row => row.financeId === data?.view.activeEngineId) || (schedules.length === 1 ? schedules[0] : null);
  const scheduleTerms = data?.view.schedules.find(row => row.id === schedule?.financeId);
  const agreements = data?.templates.filter(row => row.branch === 'serviceagreement' && row.status === 'ready' && row.tuiMode === schedule?.tuiMode && data.view.agreements.some(item => item.id === row.financeId)) || [];
  const agreement = agreements.find(row => row.id === agreementId) || agreements.find(row => row.financeId === scheduleTerms?.agreementId) || (agreements.length === 1 ? agreements[0] : null);
  const documents = [agreement, schedule].filter(Boolean);
  const selectedRoutes = drafts[schedule?.financeId]?.routeIds || [];
  const routesReady = !data?.contractRoutes?.applicable || (!!data.contractRoutes.timezone && selectedRoutes.length > 0
    && selectedRoutes.every(id => data.contractRoutes.routes.some(row => row.id === id && row.weeklyMinutes !== null)));
  async function refreshRoutes() {
    setBusy(true); setError('');
    try {
      const result = await api(`${base}/prepare?${new URLSearchParams({ payeeKey: payee.key, on, refresh: 'true' })}`);
      setData(previous => ({ ...previous, contractRoutes: result.contractRoutes }));
      onRouteCount?.(result.openRouteCount);
    } catch (error) { failure(error, onSessionExpired, setError); } finally { setBusy(false); }
  }
  async function prepare(event) {
    event.preventDefault(); if (!schedule || !agreement || !routesReady) return;
    setBusy(true); setError('');
    try {
      const documents = [agreement, schedule].map(template => {
        const draft = drafts[template.financeId];
        return { branch: template.branch, templateId: template.id, expectedRevisionId: draft.expectedRevisionId, values: values[template.id] || {},
          ...(template.branch === 'schedulea' && data.contractRoutes?.applicable ? { routeIds: draft.routeIds || [] } : {}),
          terms: { ...draft.terms, tui: tuiPayload(draft.terms.tui), contractCore: data.contractRoutes?.applicable ? undefined : corePayload(draft.terms.contractCore) } };
      });
      onPrepared(await api(`${base}/contracts`, { method: 'POST', body: JSON.stringify({ payeeKey: payee.key, effectiveDate: on, contractor: person, documents }) }));
    } catch (error) { failure(error, onSessionExpired, setError); } finally { setBusy(false); }
  }
  return <form className="contract-compose" onSubmit={prepare} aria-label="Prepare digital contract">
    <div className="contract-actions"><button type="button" onClick={onBack}>Back to onboarding</button></div>
    <h3>Prepare contract for {payee.name}</h3>
    {error && <p className="form-error" role="alert">{error}</p>}
    <ContractTable label="Contract details"><ContractRow label="Effective date">{id => <input aria-labelledby={id} type="date" required min={today} max="2100-12-31" value={on} onChange={event => setOn(event.target.value)} />}</ContractRow>
      {[['company','Legal name'],['signerName','Signer full name'],['title','Signer title'],['email','Email'],['phone','Phone']].map(([key,text]) => <ContractRow key={key} label={text}>{id => <input aria-labelledby={id} type={key === 'email' ? 'email' : 'text'} required={['company','signerName'].includes(key)} maxLength={key === 'phone' ? 40 : key === 'title' ? 80 : 160} value={person[key]} onChange={event => setPerson({ ...person, [key]: event.target.value })} />}</ContractRow>)}
    </ContractTable>
    {!data ? (error ? <button type="button" onClick={() => setOptionsAttempt(attempt => attempt + 1)}>Retry contract options</button> : <p role="status">Loading contract options…</p>) : <fieldset disabled={busy}>
      <ContractTable label="Contract documents"><ContractRow label="Schedule A">{id => schedules.length===1 ? <span>{schedule.name}</span> : <select aria-labelledby={id} required value={schedule?.id || ''} onChange={event => { setScheduleId(event.target.value); setAgreementId(''); }}><option value="">Choose a Schedule A</option>{schedules.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select>}</ContractRow>
        <ContractRow label="Service Agreement">{id => agreements.length===1 ? <span>{agreement.name}</span> : <select aria-labelledby={id} required value={agreement?.id || ''} onChange={event => setAgreementId(event.target.value)}><option value="">Choose a matching agreement</option>{agreements.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select>}</ContractRow>
      </ContractTable>
      {!schedules.length && <p role="status">No reviewed Schedule A is available. Review the built-in template fields first.</p>}
      {documents.map(template => {
        const draft = drafts[template.financeId]; if (!draft) return null;
        const setDraft = next => setDrafts(previous => ({ ...previous, [template.financeId]: typeof next === 'function' ? next(previous[template.financeId]) : next }));
        const term = (key,value) => setDraft(previous => ({ ...previous, terms: { ...previous.terms, [key]: value } }));
        return <section key={template.id} className="profile-contracts"><h4>{branchLabel(template.branch)}</h4>
          <ProfileContractFields preparing draft={draft} setDraft={setDraft} term={term} rateField={(index,key,value) => term('rates',draft.terms.rates.map((row,i) => i === index ? { ...row, [key]: value } : row))} isSchedule={template.branch === 'schedulea'} today={today} fuelBenchmarks={data.view.fuelBenchmarks || []} divisionId={division.id} on={on} onSessionExpired={onSessionExpired} routeOptions={data.contractRoutes} onRefreshRoutes={refreshRoutes} />
          <ContractFields fields={template.fields.filter(field=>template.branch!=='schedulea'||!automaticField(field))} values={values[template.id] || {}} onChange={next => setValues(previous => ({ ...previous, [template.id]: next }))} known={{ 'contract.effectiveDate': on, 'contractor.company': person.company }} />
        </section>;
      })}
      <button className="contract-primary" disabled={busy || !schedule || !agreement || !routesReady}>{busy ? 'Preparing…' : 'Prepare signing package'}</button>
    </fieldset>}
  </form>;
}

function ContractRecord({ base, contractId, onBack, onRefresh, onSessionExpired }) {
  const can = usePermissions();
  const [contract,setContract] = useState(null), [revision,setRevision] = useState(0), [error,setError] = useState(''), [copied,setCopied] = useState(false), [selected,setSelected] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api(`${base}/contracts/${contractId}`,{signal:controller.signal}).then(value => { if(!controller.signal.aborted)setContract(value); }).catch(error => { if(!controller.signal.aborted)failure(error,onSessionExpired,setError); });
    return () => controller.abort();
  },[base,contractId,revision,onSessionExpired]);
  useEffect(() => { const refresh=()=>setRevision(value=>value+1); const timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);}; },[]);
  const saved = value => { setContract(value); onRefresh(); };
  const doc = contract?.documents.find(row=>row.id===selected) || contract?.documents.find(row=>row.status==='awaiting_countersign') || contract?.documents[0];
  const locked = doc?.branch==='schedulea' && contract?.documents.some(row=>row.branch==='serviceagreement'&&row.status!=='completed');
  const link = contract ? `${window.location.origin}/contract-sign/${contract.token}` : '';
  return <section><div className="contract-actions"><button onClick={onBack}>Back to onboarding</button><button onClick={()=>setRevision(value=>value+1)}>Refresh signing status</button></div>
    {error&&<p className="form-error" role="alert">{error}</p>}{!contract?<p role="status">Loading contract…</p>:<>
      <h3>{contract.contractor.company}</h3><p>{contract.number} · {label(contract.status)} · Effective {contract.effectiveDate}</p>
      {contract.status==='awaiting_contractor'&&<div className="contract-link"><label>Private signing link<input readOnly value={link} onFocus={event=>event.target.select()} /></label><button onClick={async()=>{try{await navigator.clipboard.writeText(link);setCopied(true);}catch{setError('Select and copy the signing link.');}}}>{copied?'Copied':'Copy signing link'}</button></div>}
      {contract.profileSync?.status==='needs_review'&&<p className="form-error" role="alert">{contract.profileSync.message}</p>}
      <div className="contract-document-tabs">{contract.documents.map(row=><button key={row.id} aria-pressed={row.id===doc?.id} onClick={()=>setSelected(row.id)}>{branchLabel(row.branch)} · {label(row.status)}</button>)}</div>
      {doc&&<ContractDocument base={`${base}/contracts/${contract.id}/documents/${doc.id}`} doc={doc} version={contract.version}>
        {can('contracts.edit')&&contract.status!=='voided'&&doc.status==='awaiting_countersign'&&!locked&&<ContractSignature key={`${doc.id}:${contract.version}`} contract={contract} doc={doc} party="countersigner" base={`${base}/contracts/${contract.id}`} onSaved={saved} onSessionExpired={onSessionExpired} />}
        {locked&&doc.status==='awaiting_countersign'&&<p>Complete the Service Agreement countersignature first.</p>}
      </ContractDocument>}
      {can('contracts.edit')&&!['completed','voided'].includes(contract.status)&&<details className="contract-extra"><summary>Withdraw this package</summary><button onClick={async()=>{try{saved(await api(`${base}/contracts/${contract.id}/void`,{method:'POST',body:JSON.stringify({expectedVersion:contract.version})}));}catch(error){failure(error,onSessionExpired,setError);}}}>Withdraw signing link</button></details>}
      <details className="contract-extra"><summary>Signing history</summary>{contract.events.map((event,index)=><p key={index}>{new Date(event.at).toLocaleString()} · {event.actor} · {event.type}</p>)}</details>
    </>}
  </section>;
}

export default function ContractOnboarding({ base, division, data, onSessionExpired, onRefresh, onRouteCount, onViewChange }) {
  const can=usePermissions();
  const [payee,setPayee]=useState(null),[contractId,setContractId]=useState(null),[tab,setTab]=useState('new'),[query,setQuery]=useState('');
  if(payee)return <ContractPreparation base={base} division={division} payee={payee} today={data.today} onSessionExpired={onSessionExpired} onRouteCount={onRouteCount} onBack={()=>setPayee(null)} onPrepared={contract=>{setPayee(null);setContractId(contract.id);onRefresh();}} />;
  if(contractId)return <ContractRecord base={base} contractId={contractId} onBack={()=>{setContractId(null);onRefresh();}} onRefresh={onRefresh} onSessionExpired={onSessionExpired} />;
  const fresh=data.payees.filter(row=>row.onboarding?.stage==='ready_to_prepare');
  const signing=(data.contracts||[]).filter(row=>!['completed','voided'].includes(row.status));
  const history=(data.contracts||[]).filter(row=>['completed','voided'].includes(row.status));
  const rows=(tab==='new'?fresh:tab==='signing'?signing:history).filter(row=>(row.name||row.payee.name).toLowerCase().includes(query.trim().toLowerCase()));
  return <section><div className="contract-document-tabs" aria-label="Onboarding stages">{[['new','New profiles',fresh.length],['signing','Signing',signing.length],['history','Completed / withdrawn',history.length]].map(([key,text,count])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{text} ({count})</button>)}</div>
    {tab === 'new' && data.profileCounts && <div className="contract-actions">
      <span>{data.profileCounts.total} warehouse {data.profileCounts.total === 1 ? 'profile' : 'profiles'} · {data.profileCounts.operating} with operations</span>
      {onViewChange && <button type="button" onClick={() => onViewChange('contracts')}>View profile setup</button>}
    </div>}
    <div className="contracting-toolbar"><h3>Digital onboarding</h3><label>Search profiles<input type="search" value={query} onChange={event=>setQuery(event.target.value)} /></label></div>
    <div className="contract-table-scroll"><table className="contract-list" aria-label="Digital onboarding"><thead><tr><th>Profile</th><th>Status</th><th>Action</th></tr></thead><tbody>{rows.map(row=><tr key={row.key||row.id}><th>{row.name||row.payee.name}<small>{(row.type||row.payee.type)==='operator'?'Independent operator':'Provider'}</small></th><td>{tab==='new'?'Ready to prepare':label(row.status)}{tab==='new'&&<small>{row.onboarding.sourceStatus}</small>}</td><td>{tab==='new'?can('contracts.edit')&&<button onClick={()=>setPayee(row)}>Prepare contract</button>:<button onClick={()=>setContractId(row.id)}>Open contract</button>}</td></tr>)}</tbody></table>{!rows.length&&<p>{tab==='new' ? fresh.length ? 'No profiles match this search.' : 'No new profiles awaiting contract preparation.' : 'No matching contracts.'}</p>}</div>
  </section>;
}
