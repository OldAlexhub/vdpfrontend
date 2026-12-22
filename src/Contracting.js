import ReferenceTemplates from './ReferenceTemplates';
import ContractOnboarding from './ContractOnboarding';
import { usePermissions } from './Permissions';
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import ContractDocument from './ContractDocument';
import ProfileContracts from './ProfileContracts';
import ContractBadge from './ContractBadge';
import ProviderAccess from './ProviderAccess';
import './Contracting.css';

const handleError = (failure,onSessionExpired,setError) => failure.status === 401 ? onSessionExpired() : setError(failure.message);

function SetupStatus({ status }) {
  if (status?.code === 'agreement_needed') return <div className="contract-setup-status"><span className="contract-badge">Schedule A entered</span><span className="contract-badge contract-attention">Service terms needed</span></div>;
  if (status?.code === 'not_required') return <span className="contract-setup-optional">Optional setup · No operations</span>;
  return <ContractBadge status={status} />;
}

function TemplateLibrary({ base, onSessionExpired, onEngine }) {
  const can = usePermissions();
  const [notice,setNotice]=useState('');
  const [data,setData]=useState(null),[revision,setRevision]=useState(0),[editing,setEditing]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{const controller=new AbortController();api(base+'/templates',{signal:controller.signal}).then(setData).catch((failure)=>{if(!controller.signal.aborted)handleError(failure,onSessionExpired,setError);});return()=>controller.abort();},[base,revision,onSessionExpired]);
  async function review(event){event.preventDefault();setBusy(true);setError('');try{await api(`${base}/templates/${editing.id}/review`,{method:'POST',body:JSON.stringify({fields:editing.fields})});setEditing(null);setRevision((v)=>v+1);}catch(failure){handleError(failure,onSessionExpired,setError);}finally{setBusy(false);}}
  const updateField=(index,key,value)=>setEditing({...editing,fields:editing.fields.map((row,i)=>index===i?{...row,[key]:value}:row)});
  return <section>{error&&<p className="form-error" role="alert">{error}</p>}
    {!data&&!error&&<p role="status">Reading template library…</p>}
    {notice && <p role="status" className="contract-notice">{notice}</p>}
    {data&&!editing&&<ReferenceTemplates base={base} templates={data.templates} onEngine={onEngine}
      onSessionExpired={onSessionExpired} onReview={row=>{setNotice('');setEditing(row);setError('');}}
      onPublished={row=>{setNotice('Version '+row.version+' published for new packages.');setError('');setRevision(value=>value+1);}} />}
    {editing&&<form onSubmit={review} className="contract-template-review"><h3>{editing.name} · Review fields</h3><ContractDocument base={`${base}/templates/${editing.id}`} doc={editing} />
      <fieldset disabled={!can('contracts.edit')} className="template-fields"><div className="contract-table-scroll"><table className="contract-list"><thead><tr><th>Label / data name</th><th>Type / filled by</th><th>Page / position</th><th>Required</th></tr></thead><tbody>{editing.fields.map((row,index)=><tr key={row.id}><td><input aria-label={`Field ${index+1} label`} required value={row.label} onChange={(event)=>updateField(index,'label',event.target.value)} /><input aria-label={`Field ${index+1} data name`} required value={row.key} onChange={(event)=>updateField(index,'key',event.target.value)} /></td><td><select aria-label={`Field ${index+1} type`} value={row.type} onChange={(event)=>updateField(index,'type',event.target.value)}>{['text','number','money','date','time','days','signature','initials'].map((value)=><option key={value}>{value}</option>)}</select><select aria-label={`Field ${index+1} filled by`} value={row.fillBy} onChange={(event)=>updateField(index,'fillBy',event.target.value)}>{['staff','contractor','countersigner'].map((value)=><option key={value}>{value}</option>)}</select></td><td><input aria-label={`Field ${index+1} page`} type="number" min="1" max={editing.pageCount} value={row.page} onChange={(event)=>updateField(index,'page',Number(event.target.value))} /><details><summary>Position (%)</summary>{['x','y','w','h'].map((key)=><label key={key}>{key}<input type="number" min="0" max="100" step="0.01" value={Math.round(row[key]*10000)/100} onChange={(event)=>updateField(index,key,Number(event.target.value)/100)} /></label>)}</details></td><td><input type="checkbox" aria-label={`Field ${index+1} required`} checked={row.required} onChange={(event)=>updateField(index,'required',event.target.checked)} /><button type="button" onClick={()=>setEditing({...editing,fields:editing.fields.filter((_,i)=>i!==index)})}>Remove</button></td></tr>)}</tbody></table></div>
      <div className="contract-actions"><button type="button" onClick={()=>{const n=Math.max(0,...editing.fields.map((row)=>Number(row.id.slice(1))))+1;setEditing({...editing,fields:[...editing.fields,{id:`f${n}`,key:`field_${n}`,label:'New field',type:'text',fillBy:'staff',required:false,page:1,x:.1,y:.1,w:.3,h:.025}]});}}>Add field</button></div></fieldset><div className="contract-actions"><button className="contract-primary" disabled={busy || !can('contracts.edit')}>Save reviewed template</button><button type="button" onClick={()=>setEditing(null)}>Cancel</button></div>
    </form>}
  </section>;
}

export default function Contracting({ division, view, onSessionExpired, onProfile, onEngine, onViewChange, initialOwnerKey = '' }) {
  const can = usePermissions();
  const base = `/staff/divisions/${encodeURIComponent(division.id)}/contracting`;
  const [result, setResult] = useState(null), [revision, setRevision] = useState(0), [error, setError] = useState('');
  const endpoint = view === 'onboarding' ? base + '?view=onboarding' : base;
  const data = result?.endpoint === endpoint ? result.data : null;
  const refreshRequested = useRef(false);
  const refreshProfiles = () => { refreshRequested.current = true; setRevision(value => value + 1); };
  const [openRoutes, setOpenRoutes] = useState(null);
  const [selected, setSelected] = useState(null), [query, setQuery] = useState(''), [all, setAll] = useState(false), [saved, setSaved] = useState(false);
  const appliedOwner = useRef('');
  useEffect(() => {
    if (initialOwnerKey && data && appliedOwner.current !== initialOwnerKey) { appliedOwner.current = initialOwnerKey; setSelected(data.payees.find(row => row.key === initialOwnerKey) || null); }
  }, [data, initialOwnerKey]);
  useEffect(() => {
    if (view === 'templates') return;
    const controller = new AbortController();
    setError('');
    const url = refreshRequested.current ? endpoint + (view === 'onboarding' ? '&' : '?') + 'refresh=true' : endpoint;
    refreshRequested.current = false;
    api(url, { signal: controller.signal }).then(value => {
      if (controller.signal.aborted) return;
      setResult({ endpoint, data: value });
      setOpenRoutes(value.openRouteCount);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      setOpenRoutes(null);
      handleError(failure, onSessionExpired, setError);
    });
    return () => controller.abort();
  }, [endpoint, revision, onSessionExpired, view]);
  useEffect(() => { setSelected(null); setSaved(false); }, [division.id]);
  useEffect(() => {
    const update = () => { if (document.visibilityState !== 'hidden') setRevision((value) => value + 1); };
    const timer = setInterval(update, 60000); window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);
  if (view==='templates') return <section className="contracting">
    <header className="contracting-heading"><div><span className="section-kicker">CONTRACTING</span><h2>Reference templates</h2></div></header>
    <TemplateLibrary key={base} base={base} onSessionExpired={onSessionExpired} onEngine={onEngine} />
  </section>;
  const filtered = data?.payees.filter((row) => (all || row.hasOperations) && row.name.toLowerCase().includes(query.trim().toLowerCase())) || [];
  const edit = (row) => { setSelected(row); setSaved(false); };
  return <section className="contracting">
    <header className="contracting-heading">
      <div><span className="section-kicker">{view === 'onboarding' ? 'DIGITAL CONTRACTS' : 'RATES & SERVICE TERMS'}</span><h2>Contracting</h2></div>
      <div className="contracting-header-actions">
        {view === 'onboarding' && data && division.serviceType !== 'uber' &&
          <span className="contracting-open-routes" aria-live="polite">
            {Number.isInteger(openRoutes) ? <><strong>{openRoutes}</strong> open {openRoutes === 1 ? 'route' : 'routes'}</> : 'Open routes unavailable'}
          </span>}
        <button onClick={refreshProfiles}>Refresh profiles</button>
      </div>
    </header>
    {error && <p className="form-error" role="alert">{error} <button onClick={() => setRevision((value) => value + 1)}>Try again</button></p>}
    {view === 'onboarding' ? data ? <ContractOnboarding base={base} division={division} data={data} onViewChange={onViewChange} onSessionExpired={onSessionExpired} onRouteCount={setOpenRoutes} onRefresh={() => setRevision(value => value + 1)} /> : !error && <p role="status">Loading onboarding profiles...</p> : selected ? <>
      <div className="contract-actions"><button onClick={() => setSelected(null)}>← All profiles</button>{can('assets.view') && <button onClick={() => onProfile(selected)}>View reporting</button>}</div>
      <h3>{selected.name}</h3>
      {saved && <p className="contract-notice" role="status">Profile terms saved.</p>}
      <ProfileContracts checkRevision={revision} key={`${division.id}:${selected.key}`} division={division} kind={selected.type === 'operator' ? 'operators' : 'providers'} id={selected.id} ownerKey={selected.key} onSessionExpired={onSessionExpired} onSaved={() => { setSaved(true); setRevision((value) => value + 1); }} />
      {selected.type === 'provider' && <ProviderAccess divisionId={division.id} providerId={selected.id} />}
    </> : data ? <>
      <div className="contracting-toolbar"><h3>Provider & operator setup</h3><label>Search<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label className="contract-checkbox"><input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} />Include profiles with no operations</label></div>
      <div className="contract-table-scroll"><table className="contract-list" aria-label="Profile setup"><thead><tr><th scope="col">Profile</th><th scope="col">Profile settings</th><th scope="col">Action</th></tr></thead><tbody>{filtered.map((row) => <tr key={row.key}>
        <th scope="row"><button className="contract-text-button" onClick={() => edit(row)}>{row.name}</button><small>{row.type === 'operator' ? 'Independent operator' : 'Provider'}{!row.hasOperations ? ' · No operations' : ''}</small></th>
        <td><SetupStatus status={row.status} /></td><td><button onClick={() => edit(row)}>{can('contracts.edit') || can('engines.edit') ? 'Edit terms' : 'View terms'}</button></td>
      </tr>)}</tbody></table>{!filtered.length && <p>No matching profiles with operations. Include profiles with no operations to enter terms in advance.</p>}</div>
    </> : !error && <p role="status">Loading profile settings…</p>}
  </section>;
}
