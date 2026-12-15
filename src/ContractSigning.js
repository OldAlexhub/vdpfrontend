import { useEffect, useState } from 'react';
import { api, apiUrl } from './api';
import { documentUrl } from './documents';
import ContractFields from './ContractFields';
import ContractTable, { ContractRow } from './ContractTable';
import ContractIntroVideo from './ContractIntroVideo';
import { Brand } from './ui';
import './CalculationEngine.css';
import './ProfileContracts.css';
import './Contracting.css';

const signatureImage = (name) => { const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d'); ctx.font = 'italic 60px Georgia'; canvas.width = Math.min(900,Math.ceil(ctx.measureText(name).width)+24); canvas.height = 100; ctx.fillStyle = '#172c51'; ctx.font = 'italic 60px Georgia'; ctx.fillText(name,12,75,canvas.width-24); return { image:canvas.toDataURL('image/png'),method:'typed' }; };
export function ContractSignature({ contract, doc, party, base, onSaved, onSessionExpired, introVideo }) {
  const [name,setName] = useState(party === 'contractor' ? contract.contractor.signerName : ''), [title,setTitle] = useState(party === 'contractor' ? contract.contractor.title : '');
  const [values,setValues] = useState(doc.values || {}), [consent,setConsent] = useState(false), [busy,setBusy] = useState(false), [error,setError] = useState('');
  const [placed,setPlaced] = useState([]);
  const videoRequired = party === 'contractor' && contract.introVideo?.required && !contract.introVideo.completedAt;
  const videoReady = !videoRequired || (introVideo?.completed === true && introVideo.videoId === contract.introVideo.videoId);
  async function sign(event) {
    event.preventDefault(); if (!videoReady) { setError('Watch the introduction before signing.'); return; } setBusy(true);setError('');
    try {
      const result = await api(`${base}/documents/${doc.id}/${party === 'contractor' ? 'sign' : 'countersign'}`,{method:'POST',body:JSON.stringify({name,title,consent,values,placed,...(party === 'contractor' && introVideo ? {introVideo} : {}),expectedVersion:contract.version,signature:signatureImage(name),initials:signatureImage(name.split(/\s+/).map((part)=>part[0]).join('').slice(0,5))})});onSaved(result);
    } catch(failure) { if (onSessionExpired && failure.status === 401) onSessionExpired(); else setError(failure.message); } finally {setBusy(false);}
  }
  const date = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  return <form className="profile-contracts contract-signature" onSubmit={sign} aria-label={party === 'contractor' ? 'Sign contract document' : 'Countersign contract document'}><fieldset disabled={busy}>
    <h3>{party === 'contractor' ? 'Your signature' : 'Big Star countersignature'}</h3>
    <ContractTable label="Signer details"><ContractRow label="Full name">{(id)=><input aria-labelledby={id} required maxLength={120} readOnly={party === 'contractor'} value={name} onChange={(event)=>setName(event.target.value)} />}</ContractRow><ContractRow label="Title">{(id)=><input aria-labelledby={id} required={doc.fields.some((row)=>row.source===`${party}.title`&&row.required)} maxLength={80} value={title} onChange={(event)=>setTitle(event.target.value)} />}</ContractRow></ContractTable>
    <ContractFields fields={doc.fields} values={values} onChange={setValues} party={party} known={{'contractor.company':contract.contractor.company,'contractor.signerName':contract.contractor.signerName,'contractor.title':title,'contractor.date':date,'countersigner.name':name,'countersigner.title':title,'countersigner.date':date}} />
    <div className="contract-signature-preview" aria-label="Signature preview">{name || 'Your name'}</div>
    {doc.fields.some((row)=>row.fillBy===party&&['signature','initials'].includes(row.type)&&!row.required)&&<details className="contract-extra"><summary>Optional review marks</summary>{doc.fields.filter((row)=>row.fillBy===party&&['signature','initials'].includes(row.type)&&!row.required).map((row)=><label className="contract-consent" key={row.id}><input type="checkbox" checked={placed.includes(row.id)} onChange={(event)=>setPlaced(event.target.checked?[...placed,row.id]:placed.filter((id)=>id!==row.id))} /><span>{row.key.startsWith('incentives.')?`Incentive ${row.key.split('.')[1]} · `:''}{row.label}</span></label>)}</details>}
    <label className="contract-consent"><input type="checkbox" required checked={consent} onChange={(event)=>setConsent(event.target.checked)} /><span>I have reviewed this document, including the entered terms. I agree to sign electronically and adopt this name and my initials for its signature and initial fields.</span></label>
    {error && <p className="form-error" role="alert">{error}</p>}<button className="contract-primary" disabled={!consent || busy || !videoReady}>{busy ? 'Saving signature…' : party === 'contractor' ? 'Sign this document' : 'Countersign this document'}</button>
  </fieldset></form>;
}

export default function ContractSigning({ token }) {
  const [contract,setContract] = useState(null),[error,setError]=useState(''),[selected,setSelected]=useState(''),[refresh,setRefresh]=useState(0);
  const [introduction,setIntroduction] = useState(null);
  const base=`/contract-sign/${token}`;
  useEffect(() => { setContract(null); setError(''); setSelected(''); setIntroduction(null); }, [token]);
  useEffect(()=>{const controller=new AbortController();api(base,{signal:controller.signal}).then(setContract).catch((failure)=>{if(!controller.signal.aborted)setError(failure.message);});return()=>controller.abort();},[base,refresh]);
  useEffect(()=>{document.title='Contract signing | Compass Finance';const meta=document.createElement('meta');meta.name='referrer';meta.content='no-referrer';document.head.appendChild(meta);return()=>meta.remove();},[]);
  const doc=contract?.documents.find((row)=>row.id===selected) || contract?.documents.find((row)=>row.status==='awaiting_contractor'&&!row.locked) || contract?.documents[0];
  const policy = contract?.introVideo;
  const videoKey = `${token}:${policy?.videoId}:${policy?.required}`;
  const showIntroduction = contract?.documents.some((row) => row.status === 'awaiting_contractor') && policy?.enabled !== false && (policy?.videoId || policy?.required || policy?.unavailable) && !policy?.completedAt && introduction?.key !== videoKey;
  return <main className="contracting public-contract"><Brand /><header className="contracting-heading"><div><span className="section-kicker">COMPASS FINANCE</span><h1>Your contract</h1>{contract && <p>{contract.number} · {contract.contractor.company} · Effective {contract.effectiveDate}</p>}</div><button onClick={()=>{setError('');setRefresh((v)=>v+1);}}>Refresh</button></header>
    {error && <p className="form-error" role="alert">{error}</p>}{!contract&&!error&&<p role="status">Loading your contract…</p>}
    {showIntroduction && <ContractIntroVideo key={videoKey} policy={policy} onContinue={(completion) => setIntroduction({ key: videoKey, completion })} />}
    {contract&&doc&&!showIntroduction&&<><div className="contract-document-tabs">{contract.documents.map((row)=><button key={row.id} disabled={row.locked} aria-pressed={row.id===doc.id} onClick={()=>setSelected(row.id)}>{row.branch==='serviceagreement'?'Service agreement':'Schedule A'} · {row.status.replaceAll('_',' ')}</button>)}</div>
      <a href={documentUrl(`${base}/documents/${doc.id}/pdf?version=${contract.version}`)} target="_blank" rel="noreferrer">Open full document and entered terms</a>
      <iframe className="contract-pdf" title={doc.name} src={apiUrl(`${base}/documents/${doc.id}/pdf?version=${contract.version}`)} />
      {doc.status==='awaiting_contractor'&&!doc.locked ? <ContractSignature key={`${doc.id}:${contract.version}`} contract={contract} doc={doc} party="contractor" base={base} introVideo={introduction?.key === videoKey ? introduction.completion : null} onSaved={(value)=>{setContract(value);setSelected('');}} /> : <p className="contract-notice">{doc.status==='completed'?'This document is complete. You can download the signed copy above.':'Your signature is recorded. Awaiting Big Star countersignature.'}</p>}
    </>}
  </main>;
}
