import { useEffect, useRef, useState } from 'react';
import { api, apiUrl, apiCredentials } from './api';
import { usePermissions } from './Permissions';
import './Invoicing.css';

const money = cents => cents == null ? '—' : (cents / 100).toLocaleString('en-US', {style:'currency',currency:'USD'});
const present = value => value !== null && value !== undefined && value !== '';
const monthLabel = month => new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
function invoiceTotal(input,evidence,fields,pdcFields) {
  const rows=fields.map(field=>{const rate=input.rates[field.key],quantity=present(input.quantities[field.key])?input.quantities[field.key]:evidence.quantities[field.key];
    return {quantity,complete:present(input.quantities[field.key])||evidence.fieldCoverage?.[field.key]?.complete!==false,amount:present(rate)&&present(quantity)?Math.round(Math.round(Number(rate)*100)*Number(quantity)+Number.EPSILON):null};});
  const linked = {}, incentives = {};
  if (evidence.paratransitKpis) {
    const eligible = rows[fields.findIndex(f=>f.key==='eligibleUnfulfilled')].quantity;
    const count = present(evidence.metrics.fulfilled) ? evidence.coverage.completedTrips + Number(eligible ?? 0) : null;
    Object.assign(linked,{offered:count,accepted:count,fulfilled:count,noRiderFault:eligible});
    const otp = evidence.performance.otp;
    const rates = {
      fulfillment: evidence.fieldCoverage.completedTrips.complete && count>0 ? 1 : null,
      otp: otp.complete && !otp.estimated ? otp.value : null,
    };
    for (const [key,rule] of Object.entries(evidence.paratransitKpis)) {
      const rate = rates[key];
      incentives[key] = !present(rate) ? null : rate > rule.above ? rule.incentive : rate < rule.below ? rule.penalty : 0;
    }
  }
  const pdcs=pdcFields.map(({key})=>Object.hasOwn(incentives,key) ? incentives[key] : present(input.pdcs[key])?Math.round(Number(input.pdcs[key])*100):null);
  return {rows,linked,incentives,total:rows.every(r=>r.amount!==null&&r.complete)&&pdcs.every(p=>p!==null)?rows.reduce((n,r)=>n+r.amount,0)+pdcs.reduce((n,p)=>n+p,0):null};
}
const editableRowFields=['date','driver','plate','duty','tickets','other','value','location','ruling','description'];
function mergeSourceRows(entered,previous=[],next=[]) {
  const old=new Map(previous.map(row=>[row.sourceKey,row])),fresh=new Map(next.map(row=>[row.sourceKey,row]));
  const rows=entered.flatMap(row=>{
    if(!row.sourceKey||!old.has(row.sourceKey))return [row];
    const before=old.get(row.sourceKey),after=fresh.get(row.sourceKey);fresh.delete(row.sourceKey);
    const changed=editableRowFields.filter(key=>String(row[key]??'')!==String(before[key]??''));
    return after?[{...after,...Object.fromEntries(changed.map(key=>[key,row[key]]))}]:changed.length?[row]:[];
  });
  // A user-removed source row stays removed while editing this draft.
  return [...rows,...[...fresh.values()].filter(row=>!old.has(row.sourceKey))];
}
export default function Invoicing({division,onSessionExpired}) {
  const can=usePermissions(),editable=can('invoices.edit');
  const base=`/staff/divisions/${encodeURIComponent(division.id)}/invoicing`;
  const [catalog,setCatalog]=useState(null),[month,setMonth]=useState(''),[input,setInput]=useState(null),[evidence,setEvidence]=useState(null);
  const [saved,setSaved]=useState(null),[editing,setEditing]=useState(false),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [sourceNotice,setSourceNotice]=useState('');
  const request=useRef(0);
  const live=useRef();live.current={month,input,evidence,editing,busy,saved};
  const fail=err=>{if(err.status===401)onSessionExpired();else setError(err.message);};
  const versions=(catalog?.invoices||[]).filter(row=>row.month===month).sort((a,b)=>b.version-a.version);
  const latestId=versions[0]?.id||null;
  async function openMonth(chosen,data=catalog) {
    const token=++request.current;setMonth(chosen);setBusy('Loading invoice');setError('');setNotice('');setSourceNotice('');setInput(null);setSaved(null);setDirty(false);
    try {
      const latest=data.invoices.filter(row=>row.month===chosen).sort((a,b)=>b.version-a.version)[0];
      const result=await api(latest?`${base}/${latest.id}`:`${base}/source?month=${chosen}`);
      if(token!==request.current)return;
      setInput(result.input);setEvidence(result.evidence);setSaved(latest?result:null);setEditing(!latest&&editable);
    }catch(err){if(token===request.current)fail(err);}finally{if(token===request.current)setBusy('');}
  }
  useEffect(()=>{
    let active=true;
    api(base).then(data=>{if(!active)return;setCatalog(data);if(data.months.length)openMonth(data.months[0],data);}).catch(err=>{if(active)fail(err);});
    return()=>{active=false;};
    // Each selected division mounts its own workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[base]);
  const loaded=!!input;
  useEffect(()=>{
    if(!month||!loaded)return;
    let stopped=false,inFlight=false;
    const controller=new AbortController();
    async function check(){
      const current=live.current,token=request.current;
      if(stopped||inFlight||current.busy||document.visibilityState==='hidden')return;
      inFlight=true;
      try {
        const result=await api(`${base}/source?month=${month}`,{signal:controller.signal});
        if(stopped||token!==request.current||live.current.busy)return;
        if(result.evidence.refreshComplete===false){setSourceNotice('Automatic check could not refresh every source. Existing figures are retained; the next check will retry.');return;}
        if(result.evidence.hash===current.evidence.hash){setSourceNotice(previous=>previous.startsWith('Automatic check')?'':previous);return;}
        if(current.editing||!current.saved){
          setInput(previous=>({...previous,fares:mergeSourceRows(previous.fares,current.evidence.fares,result.evidence.fares),
            incidents:mergeSourceRows(previous.incidents,current.evidence.incidents,result.evidence.incidents),faresComplete:false,incidentsComplete:false,reviewed:false}));
          setEvidence(result.evidence);setDirty(current.editing);
          setSourceNotice('Source data changed. Current figures were updated; review before saving.');
        }else setSourceNotice('Updated source data is available. Edit as new version to use it; this saved version retains its reviewed figures.');
      }catch(err){if(!stopped){if(err.status===401)onSessionExpired();else setSourceNotice('Automatic check could not finish. Existing figures are retained; the next check will retry.');}}
      finally{inFlight=false;}
    }
    if(saved?.id)void check();
    const timer=setInterval(check,60000);
    window.addEventListener('focus',check);
    return()=>{stopped=true;controller.abort();clearInterval(timer);window.removeEventListener('focus',check);};
  },[base,month,loaded,saved?.id,onSessionExpired]);
  function update(key,value) {setInput(previous=>({...previous,[key]:value,...(key==='reviewed'?{}:{reviewed:false})}));setDirty(true);setNotice('');}
  function entry(group,key,value) {update(group,{...input[group],[key]:value});}
  async function refresh(edit=false) {
    ++request.current;
    setBusy('Refreshing published source figures');setError('');
    try {const result=await api(`${base}/refresh`,{method:'POST',body:JSON.stringify({month})});
      if(result.evidence.refreshComplete===false)throw new Error('Current sources could not all be checked. Existing figures are retained; retry shortly.');
      setSourceNotice('');setInput(previous=>({...previous,
      fares:mergeSourceRows(previous.fares,evidence.fares,result.evidence.fares),incidents:mergeSourceRows(previous.incidents,evidence.incidents,result.evidence.incidents),
      faresComplete:false,incidentsComplete:false,reviewed:false}));setEvidence(result.evidence);setEditing(true);setDirty(true);setNotice(edit?'Editing a new version. Review the current source figures.':'Source figures refreshed. Review before saving.');}
    catch(err){fail(err);}finally{setBusy('');}
  }
  async function save() {
    ++request.current;
    setBusy('Saving invoice');setError('');setNotice('');
    try {
      const result=await api(base,{method:'POST',body:JSON.stringify({input,sourceHash:evidence.hash,expectedId:latestId})});
      setInput(result.input);setEvidence(result.evidence);setSaved(result);setEditing(false);setDirty(false);
      setCatalog(previous=>({...previous,invoices:[...previous.invoices,{id:result.id,month:result.input.month,invoiceNumber:result.input.invoiceNumber,version:result.version,ready:result.ready,totalCents:result.totalCents,createdAt:result.createdAt}]}));
      setNotice(`Version ${result.version} saved. ${result.ready?'Review complete.':'Review items remain.'}`);
    }catch(err){fail(err);}finally{setBusy('');}
  }
  async function openVersion(id) {
    ++request.current;setSourceNotice('');
    setBusy('Opening saved version');setError('');setNotice('');
    try {const result=await api(`${base}/${id}`);setInput(result.input);setEvidence(result.evidence);setSaved(result);setEditing(false);setDirty(false);}
    catch(err){fail(err);}finally{setBusy('');}
  }
  async function download() {
    setBusy('Exporting workbook');setError('');
    try {
      const path=editing ? base+'/export' : base+'/'+saved.id+'/export';
      const response=await fetch(apiUrl(path),{credentials:apiCredentials,...(editing ? {
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input,sourceHash:evidence.hash}),
      } : {})});
      if(!response.ok){const body=await response.json();const err=new Error(body.message);err.status=response.status;throw err;}
      const url=URL.createObjectURL(await response.blob());
      const anchor=document.createElement('a');
      anchor.href=url;
      anchor.download='DIV13-Invoice-'+month+(editing?'':'-v'+saved.version)+'.xlsx';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(URL.revokeObjectURL.bind(URL,url),1000);
    }catch(err){fail(err);}finally{setBusy('');}
  }
  const locked=!editing||!!busy;
  const totals=input&&evidence&&catalog?invoiceTotal(input,evidence,catalog.billingFields,catalog.pdcFields):null;
  function field(label,key,type='text') {return <label key={key}>{label}<input type={type} value={input[key]??''} disabled={locked} onChange={event=>update(key,event.target.value)} /></label>;}
  function numberField(group,key,label,automatic,step='1') {
    const calculated = group==='metrics' ? totals.linked : group==='pdcs' ? totals.incentives : {};
    if (Object.hasOwn(calculated,key)) {
      const value=calculated[key];
      const hint=group==='pdcs' ? (key==='otp' ? 'Compass pickup OTP above 95%' : 'Fulfillment above 98%')
        : key==='noRiderFault' ? 'From the billable event quantity' : 'Completed trips plus billable events';
      return <div className="invoice-number"><input aria-label={label} type="number" readOnly value={present(value)?group==='pdcs'?value/100:value:''} placeholder="Not reported" /><small>{hint}</small></div>;
    }
    const override=present(input[group][key]);
    const coverage=group==='rates'||group==='pdcs'?null:evidence.fieldCoverage?.[key];
    return <div className="invoice-number"><input aria-label={label} type="number" step={step} min={group==='pdcs'?undefined:'0'} value={override?input[group][key]:automatic??''} disabled={locked} placeholder="Not reported" onChange={event=>entry(group,key,event.target.value)} />
      {present(automatic)&&<small>{override?<button type="button" disabled={locked} onClick={()=>entry(group,key,'')}>Use source: {automatic.toLocaleString()}</button>:coverage?.basis||'Published operations'}</small>}
      {!override&&coverage?.complete===false&&<small className="invoice-partial">Partial: {coverage.known} / {coverage.total} {coverage.unit}</small>}
      {!override&&evidence.notes?.[key]&&(!present(automatic)||key==='complaints'||key==='compliments'||key==='lateTrips')&&<small>{evidence.notes[key]}</small>}</div>;
  }
  const setRow=(group,index,key,value)=>update(group,input[group].map((row,i)=>i===index?{...row,[key]:value}:row));
  function rowTable(group,columns) {
    return <><div className="warehouse-table-scroll"><table className="warehouse-table invoice-detail-table"><thead><tr>{columns.map(([key,label])=><th key={key}>{label}</th>)}<th><span className="sr-only">Remove</span></th></tr></thead><tbody>{input[group].map((row,i)=><tr key={i}>{columns.map(([key,label,type])=><td key={key}>{type==='textarea'?<textarea aria-label={`${label} ${i+1}`} disabled={locked} value={row[key]??''} onChange={event=>setRow(group,i,key,event.target.value)} />:<input aria-label={`${label} ${i+1}`} type={type||'text'} min={type==='date'?`${month}-01`:type==='number'?'0':undefined} step={type==='number'?(key==='value'?'0.01':'1'):undefined} disabled={locked} value={row[key]??''} onChange={event=>setRow(group,i,key,event.target.value)} />}{key==='duty'&&row.sourceKey&&<small className="invoice-row-source">{row.reference||'Pivit fare collections'}{row.media&&<span>{row.media}</span>}{row.complete===false&&<span className="invoice-partial">Amounts: {row.amountRecords} / {row.expectedTrips} trips</span>}</small>}</td>)}<td><button type="button" disabled={locked} aria-label={`Remove ${group} row ${i+1}`} onClick={()=>update(group,input[group].filter((_,index)=>index!==i))}>Remove</button></td></tr>)}</tbody></table></div>
      {!input[group].length&&<p className="invoice-muted">No entries yet.</p>}
      {editing&&<button type="button" disabled={locked||input[group].length>=2000} onClick={()=>update(group,[...input[group],{date:`${month}-01`}])}>Add {group==='fares'?'fare':'incident'} row</button>}
    </>;
  }
  return <section className="invoicing" aria-label="Division 13 invoicing">
    <div className="invoice-heading"><div><h2>Invoicing</h2><p>CapMetro overflow service · Division 13</p></div>{catalog?.months.length>0&&<label>Service month<select aria-label="Invoice month" disabled={!!busy||dirty} value={month} onChange={event=>openMonth(event.target.value)}>{catalog.months.map(value=><option value={value} key={value}>{monthLabel(value)}</option>)}</select></label>}</div>
    <p className="invoice-muted">Excel includes the figures shown here, including partial counts and amounts. Missing values and totals that depend on incomplete data stay blank.</p>
    {sourceNotice&&<p className="invoice-notice" role="status">{sourceNotice}</p>}
    {error&&<p className="form-error" role="alert">{error}{!input&&month&&<button disabled={!!busy} onClick={()=>openMonth(month)}>Try again</button>}</p>}{notice&&<p className="invoice-notice" role="status">{notice}</p>}{busy&&<p role="status">{busy}…</p>}
    {!catalog&&!error&&!busy&&<p role="status">Loading invoicing…</p>}
    {catalog&&!catalog.months.length&&<p>No invoice months are available yet.</p>}
    {input&&evidence&&totals&&<>
      {month===catalog.currentMonth&&<p className="invoice-notice">Month in progress. Source figures run through {evidence.period?.to}. You can download the current figures now.</p>}
      <div className="invoice-toolbar"><div><strong>{editing?'Draft':`Saved version ${saved?.version}`}</strong>{dirty&&<span> · Unsaved changes</span>}{saved&&!editing&&<span> · {saved.ready?'Reviewed':'Needs review'}</span>}</div><div>
        {versions.length>0&&<select aria-label="Saved invoice version" disabled={!!busy||editing} value={saved?.id||versions[0].id} onChange={event=>openVersion(event.target.value)}>{versions.map(row=><option key={row.id} value={row.id}>Version {row.version} · {row.invoiceNumber||'Draft'}</option>)}</select>}
        {editable&&!editing&&<button disabled={!!busy} onClick={()=>refresh(true)}>Edit as new version</button>}
        {editing&&<><button disabled={!!busy} onClick={()=>refresh()}>Refresh source figures</button><button disabled={!!busy} onClick={save}>Save version</button>{dirty&&<button disabled={!!busy} onClick={()=>openMonth(month)}>Discard edits</button>}</>}
        {editable&&<button className="invoice-primary" disabled={!!busy} onClick={download}>Download Excel</button>}
      </div></div>
      {saved&&!editing&&!saved.billingPolicy&&editable&&<p className="invoice-notice">Choose Edit as new version to apply current trip and incentive rules. This download keeps the saved figures.</p>}
      <section className="invoice-source"><div><strong>Reported operations</strong><span>{evidence.coverage.publishedDays} reported days · {evidence.coverage.completedTrips.toLocaleString()} completed trips</span></div><div><span>Mileage: {evidence.coverage.milesKnown.toLocaleString()} / {evidence.coverage.completedTrips.toLocaleString()} trips</span>{evidence.notes?.passengers ? <span>Passengers from external report</span> : <span>Passengers: {evidence.coverage.passengersKnown.toLocaleString()} / {evidence.coverage.completedTrips.toLocaleString()} trips</span>}</div>
        <details><summary>Source coverage and review</summary><p>Published operations, fare collections and Compass reports fill the available fields. Partial figures are shown here for review.</p><p>{evidence.coverage.cancelled??'—'} cancelled · {evidence.coverage.noShows??'—'} no-shows · {evidence.coverage.acceptedTimestamps} recorded acceptances. {!evidence.coverage.eligibility&&'Fault and billable eligibility require review.'}</p>
          {evidence.coverage.eligibility&&<p>Billable events include {evidence.coverage.eligibility.cancellations} cancellations, {evidence.coverage.eligibility.noShows} no-shows and {evidence.coverage.eligibility.missed} missed trips. Excluded {evidence.coverage.eligibility.early} earlier cancellations and {evidence.coverage.eligibility.after} after pickup.</p>}
          {evidence.coverage.otherSourceTrips>0&&<p>{evidence.coverage.otherSourceTrips} completed trips from other published reports{evidence.fieldCoverage?' are included in the operational totals.':'. This saved version retains its original partial figures.'}</p>}
          {evidence.issues.map((issue,i)=><p key={i}>{issue.date} · {issue.reference||issue.field}: {issue.message}</p>)}
        </details>
      </section>
      <div className="invoice-panel"><h3>Invoice details</h3><div className="invoice-fields">
        {field('Contractor','contractor')}{field('Contract / PO','contractNumber')}{field('Invoice ID','invoiceNumber')}{field('Invoice date','invoiceDate','date')}
        {field('Remittance address','address')}{field('Address line 2','address2')}{field('Contractor representative','representative')}
      </div><details><summary>Accounting and purchase order</summary><div className="invoice-fields">{field('Service accounting code','serviceCode')}{field('PDC accounting code','pdcCode')}{field('Purchase order','purchaseOrder')}{field('PO line','poLine')}</div></details></div>
      <div className="invoice-panel"><h3>Invoice charges</h3><p className="invoice-muted">Customer invoice rates are separate from provider Schedule A rates.</p>
        <div className="warehouse-table-scroll"><table className="warehouse-table invoice-charge-table"><thead><tr><th>Service</th><th>Rate ($)</th><th>Quantity</th><th>Amount</th></tr></thead><tbody>{catalog.billingFields.map((field,i)=><tr key={field.key}><th scope="row">{field.label}{field.key==='eligibleUnfulfilled'&&<small>{evidence.notes?.eligibleUnfulfilled || 'Enter only reviewed billable trips.'}</small>}</th><td data-label="Rate ($)">{numberField('rates',field.key,`${field.label} rate`,null,'0.01')}</td><td data-label="Quantity">{numberField('quantities',field.key,`${field.label} quantity`,evidence.quantities[field.key],field.unit==='mile'?'0.01':'1')}</td><td data-label="Amount">{money(totals.rows[i].amount)}</td></tr>)}</tbody></table></div>
        <h4>Operational incentives and PDCs</h4><p className="invoice-muted">{evidence.paratransitKpis && 'Fulfillment and Compass pickup OTP incentives are calculated automatically. '}Enter reviewed PDCs as negative amounts and zero when none applies.</p><div className="invoice-pdcs">{catalog.pdcFields.map(field=><label key={field.key}>{field.label}{numberField('pdcs',field.key,field.label,null,'0.01')}</label>)}</div>
        <div className="invoice-total"><strong>Invoice total</strong><strong>{money(totals.total)}</strong></div>
      </div>
      <details className="invoice-panel" open><summary>Metrics and performance</summary><div className="invoice-metrics"><table className="warehouse-table"><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody>
        {evidence.paratransitKpis&&<tr><th scope="row">Trip fulfillment rate</th><td><output aria-label="Trip fulfillment rate">{totals.linked.offered>0&&evidence.fieldCoverage.completedTrips.complete?'100%':'Not reported'}</output></td></tr>}
        {evidence.performance?.otp&&<tr><th scope="row">Published OTP<small>{evidence.paratransitKpis ? 'Paratransit pickup window. The incentive uses Compass OTP.' : 'Operational pickup performance. The workbook’s 15-minute measure is calculated separately.'}</small></th><td><output aria-label="Published OTP">{evidence.performance.otp.value==null?'Not reported':`${(evidence.performance.otp.value*100).toFixed(2)}%`}</output>
          <small className={evidence.performance.otp.complete?'':'invoice-partial'}>{evidence.performance.otp.estimated?'Estimated weighting · ':''}{evidence.performance.otp.complete?'Coverage':'Partial coverage'}: {evidence.performance.otp.denominator.toLocaleString()} / {evidence.performance.otp.expectedTrips?.toLocaleString()??'unknown'} trips</small></td></tr>}
        {catalog.metricFields.map(field=><tr key={field.key}><th scope="row">{field.label}{field.key==='revenueHours'&&<small>Published duty system utilization hours; confirm the invoice definition.</small>}</th><td>{numberField('metrics',field.key,field.label,evidence.metrics[field.key],field.type==='count'?'1':'0.01')}</td></tr>)}</tbody></table></div></details>
      <details className="invoice-panel"><summary>Fare media and tickets ({input.fares.length} rows)</summary><p className="invoice-muted">Pivit reports collections by duty. Enter verified ticket and other media quantities separately. Excel shows monthly totals once the fare log is complete and the required amounts or quantities are available.</p>
        {evidence.coverage.fareExpectedTrips>0&&<p className="invoice-notice">Fare amounts: {evidence.coverage.fareAmountTrips} / {evidence.coverage.fareExpectedTrips} completed trips{present(evidence.coverage.reportedFareCents)&&<> · Reported collections {money(evidence.coverage.reportedFareCents)}</>}{evidence.coverage.fareAmountTrips===0?' · Awaiting fare collection in the published import.':''}</p>}
        {rowTable('fares',[['date','Date','date'],['driver','Driver'],['plate','Plate'],['duty','Duty / route'],['tickets','Tickets','number'],['other','Other media','number'],['value','Value ($)','number']])}
        <label className="invoice-checkbox"><input type="checkbox" disabled={locked} checked={input.faresComplete} onChange={event=>update('faresComplete',event.target.checked)} />Fare log is complete, including confirmed none if there are no entries.</label></details>
      <details className="invoice-panel"><summary>Accidents and incidents ({input.incidents.length} rows)</summary><p className="invoice-muted">Compass safety tickets for this service month, including recorded rulings. Pending rulings remain pending.</p>{rowTable('incidents',[['date','Event date','date'],['driver','Driver'],['plate','Plate'],['duty','Duty / route'],['location','Location'],['ruling','Ruling'],['description','Description','textarea']])}
        <label className="invoice-checkbox"><input type="checkbox" disabled={locked} checked={input.incidentsComplete} onChange={event=>update('incidentsComplete',event.target.checked)} />Incident log is complete, including confirmed none if there are no entries.</label></details>
      <div className="invoice-panel"><h3>Invoice review</h3><div className="invoice-fields"><label>Invoice notes<textarea disabled={locked} maxLength={2000} value={input.notes} onChange={event=>update('notes',event.target.value)} /></label><label>Review note / manual report reference<textarea disabled={locked} maxLength={2000} value={input.reviewNote} onChange={event=>update('reviewNote',event.target.value)} /></label></div>
        <label className="invoice-checkbox"><input type="checkbox" disabled={locked} checked={input.reviewed} onChange={event=>update('reviewed',event.target.checked)} />I reviewed the invoice rates, quantities, PDCs, month coverage and manual figures.</label>
        {saved&&!editing&&<>{saved.gaps.length>0&&<ul className="invoice-gaps">{saved.gaps.map(gap=><li key={gap}>{gap}</li>)}</ul>}{saved.missingMetrics.length>0&&<p className="invoice-muted">Missing or partially reported metrics — {saved.missingMetrics.join(', ')}.</p>}</>}
        {editing&&<button className="invoice-primary" disabled={!!busy} onClick={save}>Save invoice version</button>}
      </div>
    </>}
  </section>;
}
