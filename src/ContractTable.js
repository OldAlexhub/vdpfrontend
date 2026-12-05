import { useId } from 'react';

export function ContractRow({ label, children }) {
  const id = useId();
  return <tr><th scope="row" id={id}>{label}</th><td>{typeof children === 'function' ? children(id) : children}</td></tr>;
}

export default function ContractTable({ label, children }) {
  return <table className="contract-entry-table" aria-label={label}><colgroup><col className="contract-field-column" /><col /></colgroup><tbody>{children}</tbody></table>;
}
