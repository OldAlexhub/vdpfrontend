import { useEffect, useState } from 'react';
import { api } from './api';
import { usePermissions } from './Permissions';
import './Settings.css';
function AccessForm({ divisionId, providerId }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const base = `/staff/divisions/${encodeURIComponent(divisionId)}/providers/${encodeURIComponent(providerId)}/account`;
  useEffect(() => { let active = true; api(base).then((value) => { if (active) { if (value?.identity) setData(value); else setError('Provider account details are unavailable.'); } }).catch((failure) => { if (active) setError(failure.message); }); return () => { active = false; }; }, [base]);
  async function save(reset = false) {
    setBusy(true); setError(''); setNotice('');
    try {
      if (reset) { const account = await api(`/staff/users/${data.account.id}/reset-password`, { method: 'POST', body: JSON.stringify({ expectedVersion: data.account.version }) }); setData({ ...data, account }); setNotice('Temporary password: 12345678. A password change is required at next sign-in.'); }
      else { const result = await api(base, { method: 'POST', body: '{}' }); setData({ ...data, account: result.account }); setNotice(result.created ? 'Access created. Temporary password: 12345678. The provider must change it at first sign-in.' : 'The existing Orion account is linked to this profile. Its password is unchanged.'); }
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  return <section className="provider-access" aria-label="Provider portal access"><h3>Provider portal access</h3>{error && <p className="form-error" role="alert">{error}</p>}{notice && <p role="status" className="settings-notice">{notice}</p>}
    {data && <><dl><div><dt>Username · Provider number</dt><dd>{data.account?.username || data.identity.providerNumber || 'Not available'}</dd></div><div><dt>Account</dt><dd>{data.account ? !data.account.active ? 'Disabled' : data.account.mustChangePassword ? 'Password change required' : 'Active' : 'Not created'}</dd></div></dl>{data.identity.issue && <p>{data.identity.issue}</p>}{data.account ? <><p>Access covers {data.account.links.length} linked provider profile(s).</p><button disabled={busy} onClick={() => save(true)}>Reset password to 12345678</button></> : <button disabled={busy || !data.identity.providerNumber} onClick={() => save()}>Create provider access</button>}</>}
  </section>;
}
export default function ProviderAccess(props) { const can = usePermissions(); return can('users.manage') ? <AccessForm key={`${props.divisionId}:${props.providerId}`} {...props} /> : null; }
