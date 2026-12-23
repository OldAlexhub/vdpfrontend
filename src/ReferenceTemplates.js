import { useEffect, useRef, useState } from 'react';
import { api, apiCredentials, apiUrl } from './api';
import { FormPage } from './ContractDocument';
import { usePermissions } from './Permissions';

const title = row => {
  if (row.financeId === 'div13-provider') return 'TUI Schedule A';
  if (row.branch === 'schedulea') return row.name ? 'Schedule A · ' + row.name : 'TUI Schedule A';
  return row.tuiMode === 'non_tui' ? 'Service Agreement' : 'TUI Service Agreement';
};
const clean = value => value.trim().replace(/\s+/g,' ');

async function downloadPdf(path, name) {
  const response = await fetch(apiUrl(path), { credentials:apiCredentials, redirect:'error', headers:{Accept:'application/pdf'} });
  if (!response.ok || response.headers.get('Content-Type')?.split(';')[0] !== 'application/pdf') {
    const failure = new Error('The PDF could not be downloaded. Please try again.');
    failure.status = response.status;
    throw failure;
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name+'.pdf';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function TemplateReader({ base, current, version, onReview, onEngine, onPublished, onSessionExpired, editing, setEditing }) {
  const can = usePermissions();
  const path = base+'/templates/'+version.id;
  const latest = version.id === current.id;
  const [form,setForm] = useState(null);
  const [page,setPage] = useState(1);
  const [zoom,setZoom] = useState(false);
  const [selected,select] = useState('');
  const [draft,setDraft] = useState({});
  const [summary,setSummary] = useState('');
  const [review,setReview] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const scroll = useRef(null);
  useEffect(()=>{
    const controller = new AbortController();
    api(path+'/form',{signal:controller.signal}).then(setForm).catch(failure=>{
      if (controller.signal.aborted) return;
      if (failure.status===401) onSessionExpired();
      else setError(failure.message);
    });
    return ()=>controller.abort();
  },[path,onSessionExpired]);

  const all = form?.clauses || [];
  const clauses = all.filter(row=>row.page===page);
  const clause = clauses.find(row=>row.id===selected) || clauses[0];
  const changed = all.filter(row=>draft[row.id] !== undefined && clean(draft[row.id]) !== row.text);
  const pages = review?.pages || form?.pages;
  useEffect(()=>{
    const container=scroll.current;
    if (!editing || !container || !clause) return;
    const area=container.querySelector('[data-selected="true"]');
    if (!area) return;
    const bounds=container.getBoundingClientRect(), target=area.getBoundingClientRect();
    if (target.top<bounds.top || target.bottom>bounds.bottom)
      container.scrollTop += target.top-bounds.top-32;
    if (target.left<bounds.left || target.right>bounds.right)
      container.scrollLeft += target.left-bounds.left-18;
  },[clause,editing,zoom,review]);
  function discard() {
    setEditing(false); setDraft({}); setReview(null); setSummary(''); select(''); setError('');
  }
  async function perform(action) {
    setBusy(true); setError('');
    try { await action(); }
    catch (failure) {
      if (failure.status===401) onSessionExpired();
      else setError(failure.message);
    } finally { setBusy(false); }
  }
  function save() {
    const payload = {expectedVersion:current.version, formHash:current.formHash, summary,
      changes:changed.map(row=>({id:row.id,text:draft[row.id]})), reviewedHash:review?.formHash};
    return perform(async()=>{
      const result = await api(path+'/wording'+(review?'':'/review'),{method:'POST',body:JSON.stringify(payload)});
      if (review) { discard(); onPublished(result); }
      else { setReview(result); setPage(changed[0].page); select(changed[0].id); }
    });
  }

  return <>
    <div className="reference-tools">
      <div>
        <strong>{title(current)} · Version {version.version}</strong>
        <p>{latest?'Used for new signing packages.':'Historical version · Read only'}
          {version.createdAt && ' Published '+new Date(version.createdAt).toLocaleDateString('en-US')}
          {version.by && ' by '+version.by}</p>
        {version.summary && <p>{version.summary}</p>}
      </div>
      {!editing && <div className="contract-actions">
        {latest && can('engines.view') && <button type="button" onClick={()=>onEngine(current.branch==='schedulea'?'schedules':'agreements',current.financeId)}>Rates / terms</button>}
        {latest && can('contracts.edit') && <button type="button" onClick={()=>onReview(structuredClone(current))}>Review fields</button>}
        <button type="button" disabled={busy} onClick={()=>perform(()=>downloadPdf(path+'/pdf',title(current)+' v'+version.version))}>Download PDF</button>
        {latest && can('contracts.edit') && <button type="button" className="contract-primary" disabled={!form || busy} onClick={()=>setEditing(true)}>Edit wording</button>}
      </div>}
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {!form && !error && <p role="status">Loading digital document…</p>}
    {form && <div className={editing?'reference-layout editing':'reference-layout'}>
      <section className="contract-reader" aria-label={title(current)}>
        <div className="contract-actions">
          <button type="button" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button>
          <select aria-label="Document page" value={page} onChange={e=>setPage(Number(e.target.value))}>
            {pages.map((_,i)=><option key={i} value={i+1}>Page {i+1} of {pages.length}{changed.some(row=>row.page===i+1)?' · Edited':''}</option>)}
          </select>
          <button type="button" disabled={page===pages.length} onClick={()=>setPage(page+1)}>Next</button>
          <button type="button" aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?'Fit page':'Zoom in'}</button>
          {review && <strong>Proposed version</strong>}
        </div>
        <div key={page} ref={scroll} className="contract-page-scroll" tabIndex={0}>
          <div className={zoom?'contract-page-zoom':''}>
            <FormPage page={pages[page-1]} number={page}>
              {editing && clauses.map(row=><g key={row.id} aria-hidden="true" data-selected={row===clause} className={'clause-area'+
                (review ? (changed.includes(row)?' revised':'') : row===clause?' selected':'')}
                onClick={()=>select(row.id)}>
                {row.boxes.map(([x,y,width,height],i)=><rect key={i} {...{x,y,width,height}} />)}
              </g>)}
            </FormPage>
          </div>
        </div>
      </section>
      {editing && <aside className="clause-editor">
        <h4>{review?'Review changes':'Edit wording'}</h4>
        <p>Changes apply to newly prepared packages only. Packages already sent or signed keep their version.</p>
        <fieldset disabled={busy}>
          {review ? <>
            {changed.map(row=><div className="clause-change" key={row.id}>
              <button type="button" onClick={()=>{setPage(row.page);select(row.id);}}>Show page {row.page}</button>
              <details><summary>Previous wording</summary><p>{row.text}</p></details>
              <strong>New wording</strong><p>{clean(draft[row.id])}</p>
            </div>)}
            <button type="button" onClick={()=>setReview(null)}>Continue editing</button>
          </> : <>
            {clause ? <>
              <label>Clause on page {page}
                <select value={clause.id} onChange={e=>select(e.target.value)}>
                  {clauses.map(row=><option key={row.id} value={row.id}>{row.text.slice(0,65)}{row.text.length>65?'…':''}</option>)}
                </select>
              </label>
              <label>Clause wording
                <textarea rows="9" maxLength={8000} value={draft[clause.id] ?? clause.text}
                  onChange={e=>{setError('');setDraft({...draft,[clause.id]:e.target.value});}} />
              </label>
              <button type="button" disabled={!changed.includes(clause)} onClick={()=>setDraft({...draft,[clause.id]:clause.text})}>Reset clause</button>
            </> : <p>This page has no editable clauses. Choose another page.</p>}
            <p>Select wording on the page or use the clause list. Use Review fields for signature and answer positions. Rate calculations stay in Rates / terms.</p>
            <label>Change summary (optional)<input maxLength={250} value={summary} onChange={e=>setSummary(e.target.value)}/></label>
          </>}
          <p>{changed.length} {changed.length===1?'clause':'clauses'} changed</p>
          <div className="contract-actions">
            <button type="button" className="contract-primary" disabled={!changed.length || changed.some(row=>!clean(draft[row.id]))} onClick={save}>
              {review?'Publish new version':'Review changes'}
            </button>
            <button type="button" onClick={discard}>Cancel</button>
          </div>
        </fieldset>
      </aside>}
    </div>}
  </>;
}

export default function ReferenceTemplates({templates,...props}) {
  const [family,setFamily] = useState('');
  const [versionId,setVersion] = useState('');
  const [editing,setEditing] = useState(false);
  const current = templates.find(row=>row.family===family) || templates.find(row=>row.branch==='serviceagreement') || templates[0];
  if (!current) return <p>No digital templates available.</p>;
  const versions = current.versions || [current];
  const version = versions.find(row=>row.id===versionId) || versions[0];
  return <section className="reference-templates">
    <div className="reference-select">
      <div className="contract-document-tabs" role="group" aria-label="Digital templates">
        {templates.map(row=><button type="button" key={row.id} aria-pressed={current.id===row.id} disabled={editing}
          onClick={()=>{ setFamily(row.family);setVersion(''); }}>{title(row)}</button>)}
      </div>
      <label>Version history
        <select disabled={editing} value={version.id} onChange={e=>setVersion(e.target.value)}>
          {versions.map(row=><option key={row.id} value={row.id}>Version {row.version}{row.id===current.id?' · Current':''}
            {row.kind==='fields'?' · Fields':row.kind==='wording'?' · Wording':''}</option>)}
        </select>
      </label>
    </div>
    <TemplateReader key={version.id} {...props} current={current} version={version} editing={editing} setEditing={setEditing}
      onPublished={row=>{setVersion('');props.onPublished(row);}}/>
  </section>;
}
