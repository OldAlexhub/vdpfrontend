import { usePermissions } from './Permissions';
import { useEffect, useRef, useState } from 'react';
import { api, apiUrl, apiCredentials } from './api';
import ProfileContracts, { ContractBadge } from './ProfileContracts';
import ProviderAccess from './ProviderAccess';
import ContractTable, { ContractRow } from './ContractTable';
import './Contracting.css';

const branchName = (branch) => branch==='serviceagreement'?'Service agreement':'Schedule A';
const handleError = (failure,onSessionExpired,setError) => failure.status === 401 ? onSessionExpired() : setError(failure.message);

function SetupStatus({ status }) {
  if (status?.code === 'agreement_needed') return <div className="contract-setup-status"><span className="contract-badge">Schedule A entered</span><span className="contract-badge contract-attention">Service terms needed</span></div>;
  if (status?.code === 'not_required') return <span className="contract-setup-optional">Optional setup · No operations</span>;
  return <ContractBadge status={status} />;
}

function TemplateLibrary({ base, onSessionExpired, onEngine }) {
  const can = usePermissions();
  const [data,setData]=useState(null),[revision,setRevision]=useState(0),[editing,setEditing]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [branch,setBranch]=useState('schedulea'),[tuiMode,setTuiMode]=useState('tui'),[file,setFile]=useState(null);
  useEffect(()=>{const controller=new AbortController();api(base+'/templates',{signal:controller.signal}).then(setData).catch((failure)=>{if(!controller.signal.aborted)handleError(failure,onSessionExpired,setError);});return()=>controller.abort();},[base,revision,onSessionExpired]);
  async function upload(event){event.preventDefault();setBusy(true);setError('');try{const query=new URLSearchParams({branch,tuiMode,filename:file.name});const response=await fetch(apiUrl(`${base}/templates?${query}`),{method:'POST',credentials:apiCredentials,headers:{'Content-Type':'application/pdf'},body:file});const value=await response.json();if(!response.ok){const failure=new Error(value.message);failure.status=response.status;throw failure;}setRevision((v)=>v+1);setEditing(value);setFile(null);}catch(failure){handleError(failure,onSessionExpired,setError);}finally{setBusy(false);}}
  async function review(event){event.preventDefault();setBusy(true);setError('');try{await api(`${base}/templates/${editing.id}/review`,{method:'POST',body:JSON.stringify({fields:editing.fields})});setEditing(null);setRevision((v)=>v+1);}catch(failure){handleError(failure,onSessionExpired,setError);}finally{setBusy(false);}}
  const updateField=(index,key,value)=>setEditing({...editing,fields:editing.fields.map((row,i)=>index===i?{...row,[key]:value}:row)});
  return <section>{error&&<p className="form-error" role="alert">{error}</p>}<details className="contract-upload" hidden={!can('contracts.edit')}><summary>Add blank reference template</summary><form className="profile-contracts" onSubmit={upload}><ContractTable label="New template"><ContractRow label="Document type">{(id)=><select aria-labelledby={id} value={branch} onChange={(event)=>setBranch(event.target.value)}><option value="schedulea">Schedule A</option><option value="serviceagreement">Service agreement</option></select>}</ContractRow><ContractRow label="Agreement arrangement">{(id)=><select aria-labelledby={id} value={tuiMode} onChange={(event)=>setTuiMode(event.target.value)}><option value="tui">TUI</option><option value="non_tui">Non-TUI</option></select>}</ContractRow><ContractRow label="PDF file">{(id)=><input aria-labelledby={id} type="file" accept="application/pdf,.pdf" required onChange={(event)=>setFile(event.target.files[0])} />}</ContractRow></ContractTable><p className="contract-table-note">Up to 10 MB. Review the detected fields before use. Uploading the same filename creates a new version.</p><button className="contract-primary" disabled={!file||busy}>{busy?'Reading PDF…':'Add template'}</button></form></details>
    {!data&&!error&&<p role="status">Reading template library…</p>}
    {data&&!editing&&<div className="contract-table-scroll"><table className="contract-list"><thead><tr><th>Template</th><th>Type</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data.templates.map((row)=><tr key={row.id}><th>{row.name}<small>{row.filename} · v{row.version}</small></th><td>{branchName(row.branch)}<small>{row.tuiMode==='tui'?'TUI':'Non-TUI'}</small></td><td>{row.status==='ready'?'Ready':'Review fields'}</td><td><button onClick={()=>{setEditing(structuredClone(row));setError('');}}>Review fields</button>{can('engines.view') && <button onClick={()=>onEngine(row.branch==='schedulea'?'schedules':'agreements',row.financeId)}>Rates / terms</button>}</td></tr>)}</tbody></table></div>}
    {editing&&<form onSubmit={review} className="contract-template-review"><h3>{editing.name} · Review fields</h3><a href={apiUrl(`${base}/templates/${editing.id}/pdf`)} target="_blank" rel="noreferrer">Open reference PDF</a><p>Check labels, who fills each field, and its position. Saved changes create a new template version.</p><iframe title="Template preview" className="contract-pdf" src={apiUrl(`${base}/templates/${editing.id}/pdf`)} />
      <fieldset disabled={!can('contracts.edit')} className="template-fields"><div className="contract-table-scroll"><table className="contract-list"><thead><tr><th>Label / data name</th><th>Type / filled by</th><th>Page / position</th><th>Required</th></tr></thead><tbody>{editing.fields.map((row,index)=><tr key={row.id}><td><input aria-label={`Field ${index+1} label`} required value={row.label} onChange={(event)=>updateField(index,'label',event.target.value)} /><input aria-label={`Field ${index+1} data name`} required value={row.key} onChange={(event)=>updateField(index,'key',event.target.value)} /></td><td><select aria-label={`Field ${index+1} type`} value={row.type} onChange={(event)=>updateField(index,'type',event.target.value)}>{['text','number','money','date','time','days','signature','initials'].map((value)=><option key={value}>{value}</option>)}</select><select aria-label={`Field ${index+1} filled by`} value={row.fillBy} onChange={(event)=>updateField(index,'fillBy',event.target.value)}>{['staff','contractor','countersigner'].map((value)=><option key={value}>{value}</option>)}</select></td><td><input aria-label={`Field ${index+1} page`} type="number" min="1" max={editing.pageCount} value={row.page} onChange={(event)=>updateField(index,'page',Number(event.target.value))} /><details><summary>Position (%)</summary>{['x','y','w','h'].map((key)=><label key={key}>{key}<input type="number" min="0" max="100" step="0.01" value={Math.round(row[key]*10000)/100} onChange={(event)=>updateField(index,key,Number(event.target.value)/100)} /></label>)}</details></td><td><input type="checkbox" aria-label={`Field ${index+1} required`} checked={row.required} onChange={(event)=>updateField(index,'required',event.target.checked)} /><button type="button" onClick={()=>setEditing({...editing,fields:editing.fields.filter((_,i)=>i!==index)})}>Remove</button></td></tr>)}</tbody></table></div>
      <div className="contract-actions"><button type="button" onClick={()=>{const n=Math.max(0,...editing.fields.map((row)=>Number(row.id.slice(1))))+1;setEditing({...editing,fields:[...editing.fields,{id:`f${n}`,key:`field_${n}`,label:'New field',type:'text',fillBy:'staff',required:false,page:1,x:.1,y:.1,w:.3,h:.025}]});}}>Add field</button></div></fieldset><div className="contract-actions"><button className="contract-primary" disabled={busy || !can('contracts.edit')}>Save reviewed template</button><button type="button" onClick={()=>setEditing(null)}>Cancel</button></div>
    </form>}
  </section>;
}

export default function Contracting({ division, view, onSessionExpired, onProfile, onEngine, initialOwnerKey = '' }) {
  const can = usePermissions();
  const base = `/staff/divisions/${encodeURIComponent(division.id)}/contracting`;
  const [data, setData] = useState(null), [revision, setRevision] = useState(0), [error, setError] = useState('');
  const [selected, setSelected] = useState(null), [query, setQuery] = useState(''), [all, setAll] = useState(false), [saved, setSaved] = useState(false);
  const appliedOwner = useRef('');
  useEffect(() => {
    if (initialOwnerKey && data && appliedOwner.current !== initialOwnerKey) { appliedOwner.current = initialOwnerKey; setSelected(data.payees.find(row => row.key === initialOwnerKey) || null); }
  }, [data, initialOwnerKey]);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api(base, { signal: controller.signal }).then((value) => { if (!controller.signal.aborted) setData(value); }).catch((failure) => { if (!controller.signal.aborted) handleError(failure, onSessionExpired, setError); });
    return () => controller.abort();
  }, [base, revision, onSessionExpired]);
  useEffect(() => { setData(null); setSelected(null); setSaved(false); }, [division.id]);
  useEffect(() => {
    const update = () => { if (document.visibilityState !== 'hidden') setRevision((value) => value + 1); };
    const timer = setInterval(update, 60000); window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);
  const filtered = data?.payees.filter((row) => (all || row.hasOperations) && row.name.toLowerCase().includes(query.trim().toLowerCase())) || [];
  const edit = (row) => { setSelected(row); setSaved(false); };
  return <section className="contracting">
    <header className="contracting-heading"><div><span className="section-kicker">RATES & SERVICE TERMS</span><h2>Contracting</h2><p>Set rates and service terms for each provider or independent operator. Saved settings apply to their calculations.</p></div><button onClick={() => setRevision((value) => value + 1)}>Refresh setup</button></header>
    {error && <p className="form-error" role="alert">{error} <button onClick={() => setRevision((value) => value + 1)}>Try again</button></p>}
    {view === 'templates' ? <><p>Optional blank references for defining styles. Enter provider rates and service terms in Profile setup.</p><TemplateLibrary base={base} onSessionExpired={onSessionExpired} onEngine={onEngine} /></> : selected ? <>
      <div className="contract-actions"><button onClick={() => setSelected(null)}>← All profiles</button>{can('assets.view') && <button onClick={() => onProfile(selected)}>View reporting</button>}</div>
      <h3>{selected.name}</h3>
      {saved && <p className="contract-notice" role="status">Profile terms saved. Earlier versions remain in history.</p>}
      <ProfileContracts key={`${division.id}:${selected.key}`} division={division} kind={selected.type === 'operator' ? 'operators' : 'providers'} id={selected.id} ownerKey={selected.key} onSessionExpired={onSessionExpired} onSaved={() => { setSaved(true); setRevision((value) => value + 1); }} />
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

