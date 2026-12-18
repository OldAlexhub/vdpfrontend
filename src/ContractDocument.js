import { useEffect, useState } from 'react';
import { api, apiUrl } from './api';
import { documentUrl } from './documents';

export function FormPage({ page, fields=[], number, children }) {
  const { width, height, runs, rules, calendar } = page;
  return <svg className="contract-sheet" viewBox={`0 0 ${width} ${height}`} aria-label={`Page ${number}`}>
    {rules.map(([x1,y1,x2,y2,strokeWidth],i) =>
      <line key={i} {...{x1,y1,x2,y2,strokeWidth}} stroke="black" />)}
    {runs.map(({text,font,size,y,words},i) => {
      // Retain the print layout's word positions on justified lines and around
      // fillable blanks, even when the browser substitutes a different font.
      const positioned = words.length>4 || text.includes('__');
      return <text key={i} x={words[0]} y={y} textLength={positioned?undefined:words[words.length-2]+words[words.length-1]-words[0]}
        lengthAdjust="spacingAndGlyphs" fontSize={size}
        fontFamily={font.startsWith('sans')?'Arial, sans-serif':font==='mono'?'monospace':'Times New Roman, serif'}
        fontWeight={font.endsWith('Bold')?'bold':'normal'}>{positioned
          ? text.split(/\s+/).flatMap((word,j)=>[j?' ':'',<tspan key={j} x={words[2*j]} y={y}
            textLength={words[2*j+1]} lengthAdjust="spacingAndGlyphs">{word}</tspan>])
          : text}</text>;
    })}
    {calendar && <foreignObject x={calendar.x} y={calendar.y} width="444" height="525">
      <table className="contract-cycle-table">
        <thead><tr>{calendar.columns.map(name=><th key={name}>{name}</th>)}</tr></thead>
        <tbody>{calendar.rows.map(row=><tr key={row[0]}>{row.map((cell,i)=><td key={i}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </foreignObject>}
    {fields.map(({x,y,w,h,text,image},i) => image
      ? <image key={i} href={image} x={x*width} y={y*height} width={w*width} height={h*height} />
      : <text key={i} x={x*width+1} y={(y+h)*height-2.6} fontFamily="Arial, sans-serif" fill="#101f59"
          fontSize={Math.min(10.5,(w*width-2)/(Math.max(1,text.length)*0.6))}>{text}</text>)}
    {children}
  </svg>;
}

function DigitalReader({ path, title, children }) {
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [index,setIndex] = useState(0);
  const [zoom,setZoom] = useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    api(path,{signal:controller.signal}).then(setData).catch(failure=>{
      if (!controller.signal.aborted) setError(failure.message);
    });
    return ()=>controller.abort();
  },[path]);
  if (error) return <p role="alert" className="form-error">{error}</p>;
  if (!data) return <p role="status">Loading agreement…</p>;
  const { pages, fields=[], terms=[] } = data;
  const count = pages.length + (terms.length ? 1 : 0);
  return <>
    <section className="contract-reader" aria-label={title}>
      <div className="contract-actions">
        <button type="button" disabled={!index} onClick={()=>setIndex(index-1)}>Previous</button>
        <select aria-label="Document page" value={index} onChange={e=>setIndex(Number(e.target.value))}>
          {pages.map((_,i)=><option key={i} value={i}>Page {i+1} of {pages.length}</option>)}
          {!!terms.length && <option value={pages.length}>Entered terms</option>}
        </select>
        <button type="button" disabled={index===count-1} onClick={()=>setIndex(index+1)}>Next</button>
        {!!terms.length && <button type="button" aria-pressed={index===pages.length}
          onClick={()=>setIndex(index===pages.length?0:pages.length)}>{index===pages.length?'Agreement':'Entered terms'}</button>}
        {pages[index] && <button type="button" aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?'Fit page':'Zoom in'}</button>}
      </div>
      <div key={index} className="contract-page-scroll" tabIndex={0}>
        {pages[index] ? <div className={zoom?'contract-page-zoom':''}>
          <FormPage page={pages[index]} fields={fields.filter(f=>f.page===index+1)} number={index+1}/>
        </div> : <article className="contract-entered"><h3>Entered contract terms</h3>
          {terms.map(({text,strong},i)=><p key={i}>{strong?<strong>{text}</strong>:text}</p>)}
        </article>}
      </div>
    </section>
    {children}
  </>;
}

export default function ContractDocument({ base, doc, version, children }) {
  const query = version == null ? '' : `?version=${version}`;
  const pdf = base+'/pdf'+query;
  const path = base+'/form'+query;
  return <>
    <a href={documentUrl(pdf)} target="_blank" rel="noreferrer">
      {doc.status==='completed'?'Open signed PDF':'Open PDF'}
    </a>
    {doc.formHash ? <DigitalReader key={path} path={path} title={doc.name}>{children}</DigitalReader>
      : <><iframe className="contract-pdf" title={doc.name} src={apiUrl(pdf)}/>{children}</>}
  </>;
}
