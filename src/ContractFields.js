import ContractTable, { ContractRow } from './ContractTable';

export default function ContractFields({ fields = [], values = {}, onChange, party = 'staff', known = {}, label = 'Document fields' }) {
  const change = (field, value) => onChange({ ...values, [field.id]: value });
  const visible = fields.filter((row) => row.fillBy === party && !['signature','initials'].includes(row.type) && known[row.source] === undefined);
  if (!visible.length) return null;
  const renderRows = (rows, tableLabel) => <ContractTable label={tableLabel}>{rows.map((field) => <ContractRow key={field.id} label={<>{field.key.startsWith('incentives.') && `Incentive ${field.key.split('.')[1]} · `}{field.label}{!field.required && <small> (optional)</small>}</>}>{(id) => {
    const value = known[field.source] ?? values[field.id] ?? '';
    if (field.type === 'days') return <div className="contract-days" role="group" aria-labelledby={id}>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((day) => <label key={day}><input type="checkbox" checked={Array.isArray(value) && value.includes(day)} onChange={(event) => change(field,event.target.checked ? [...(Array.isArray(value)?value:[]),day] : value.filter((v)=>v!==day))} />{day}</label>)}</div>;
    return <input aria-labelledby={id} type={['date','time'].includes(field.type) ? field.type : 'text'} inputMode={['number','money'].includes(field.type) ? 'decimal' : undefined} maxLength={160} required={field.required} readOnly={known[field.source] !== undefined} value={value} onChange={(event)=>change(field,event.target.value)} />;
  }}</ContractRow>)}</ContractTable>;
  const optional = visible.filter((row) => !row.required);
  const required = visible.filter((row) => row.required);
  return <>{required.length>0&&renderRows(required,label)}{optional.length>0&&<details className="contract-extra"><summary>Additional fields <span>Optional</span></summary>{renderRows(optional,`${label} (optional)`)}</details>}</>;
}
