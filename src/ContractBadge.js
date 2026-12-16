import './ContractBadge.css';

export default function ContractBadge({ status }) {
  if (!status || status.code === 'not_required') return null;
  return <span className={`contract-badge${status.attention ? ' contract-attention' : ''}`}>{status.message}</span>;
}
