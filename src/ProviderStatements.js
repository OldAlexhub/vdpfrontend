import { useEffect, useState } from 'react';
import { api } from './api';
import StatementDocument, { statementDate, statementMoney } from './StatementDocument';
import StatementQuestions from './StatementQuestions';
import './Statements.css';
import './StatementWorkflow.css';

const aspects = ['Service', 'TUI / incentives', 'Fuel', 'Leases', 'Adjustments / tolls', 'Other'];
export default function ProviderStatements({ onSessionExpired }) {
  const [statements, setStatements] = useState(null), [selectedId, setSelectedId] = useState(''), [loaded, setLoaded] = useState(null);
  const statement = loaded?.releaseId === selectedId ? loaded.document : null;
  const [tab, setTab] = useState('vdps'), [revision, setRevision] = useState(0), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false), [question, setQuestion] = useState({ aspect: 'Service', subject: '', message: '' }), [history, setHistory] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController(); let loading = false;
    const load = async () => {
      if (loading || controller.signal.aborted) return; loading = true;
      try { const data = await api('/provider/statements', { signal: controller.signal }); if (!controller.signal.aborted) setStatements(data.statements); }
      catch (failure) { if (!controller.signal.aborted) { if (failure.status === 401) onSessionExpired?.(); else setError(failure.message); } }
      finally { loading = false; }
    };
    load(); const timer = setInterval(load, 30000);
    window.addEventListener('focus', load);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', load); };
  }, [revision, onSessionExpired]);
  useEffect(() => {
    if (selectedId && statements && !statements.some(row => row.id === selectedId)) {
      setSelectedId(''); setLoaded(null); setNotice('Accounting pulled back this VDP.');
    }
  }, [selectedId, statements]);
  useEffect(() => {
    setLoaded(null); setError(''); setAsking(false);
    if (!selectedId) return;
    const controller = new AbortController();
    api(`/provider/statements/${selectedId}`, { signal: controller.signal }).then(data => { if (!controller.signal.aborted) setLoaded({ releaseId: selectedId, document: data }); }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [selectedId, revision]);
  // Polling approval status must not replace a released document with live data.
  const latestStatus = statements?.find(row => row.id === selectedId);
  const approval = latestStatus?.approval || statement?.approval;
  async function perform(action) {
    setBusy(true); setError('');
    try { await action(); setRevision(value => value + 1); }
    catch (failure) { if (failure.status === 401) onSessionExpired?.(); else setError(failure.message); }
    finally { setBusy(false); }
  }
  async function ask(event) {
    event.preventDefault();
    await perform(async () => { await api(`/provider/statements/${selectedId}/questions`, { method: 'POST', body: JSON.stringify(question) }); setAsking(false); setQuestion({ aspect: 'Service', subject: '', message: '' }); setTab('questions'); });
  }
  return <section className="vdp-workspace provider-vdp-workspace" aria-label="Your VDP statements"><div className="provider-section-heading"><h2>Your VDP statements</h2><p>Review released statements and keep your questions together with accounting.</p></div>
    <div className="vdp-tabs" role="group" aria-label="Provider workspace sections"><button aria-pressed={tab === 'vdps'} onClick={() => setTab('vdps')}>Statements</button><button aria-pressed={tab === 'questions'} onClick={() => setTab('questions')}>Questions & answers</button></div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {tab === 'questions' ? <StatementQuestions base="/provider" provider revision={revision} onSessionExpired={onSessionExpired} /> : selectedId ? <>
      <div className="vdp-toolbar"><button onClick={() => setSelectedId('')}>← All statements</button>{statement && <><button onClick={() => window.print()}>Print / Save PDF</button><button disabled={busy} onClick={() => setAsking(value => !value)}>Ask accounting a question</button>{!approval && !statement.superseded && !latestStatus?.superseded && <button className="statement-primary" disabled={busy} onClick={() => perform(() => api(`/provider/statements/${selectedId}/approve`, { method: 'POST', body: '{}' }))}>Approve VDP</button>}</>}</div>
      {statement ? <><div className="vdp-approval"><strong>{approval ? approval.method === 'automatic' ? 'Automatically approved' : 'Approved by provider' : statement.superseded || latestStatus?.superseded ? 'Replaced by a newer released version' : 'Awaiting your approval'}</strong><p>{approval ? `${new Date(approval.at).toLocaleString()}. ` : ''}Submission deadline: {statementDate(statement.cycle.submissionCloseDate)} (end of day, Eastern time). Unapproved statements auto-approve after this deadline, including when a question is open. Approval does not confirm payment.</p></div>
        {asking && <form className="vdp-reply" onSubmit={ask}><h3>Ask about this VDP</h3><label>Statement aspect<select value={question.aspect} onChange={event => setQuestion({ ...question, aspect: event.target.value })}>{aspects.map(value => <option key={value}>{value}</option>)}</select></label><label>Subject<input required maxLength="120" value={question.subject} onChange={event => setQuestion({ ...question, subject: event.target.value })} /></label><label>Your question<textarea required maxLength="4000" value={question.message} onChange={event => setQuestion({ ...question, message: event.target.value })} /></label><button disabled={busy}>Send question</button></form>}
        <StatementDocument statement={{ ...statement, approval }} showReview={false} />
      </> : <p role="status">Opening your released VDP…</p>}
    </> : <>{statements ? <><label className="vdp-check"><input type="checkbox" checked={history} onChange={event => setHistory(event.target.checked)} />Include earlier released versions</label><div className="vdp-table-scroll provider-release-list"><table aria-label="Released VDPs"><thead><tr><th>Provider / division</th><th>Service period</th><th>Amount</th><th>Approval</th><th>Action</th></tr></thead><tbody>{statements.filter(row => history || !row.superseded).map(row => <tr key={row.id}><th scope="row">{row.provider.name}<small>{row.division.name} · v{row.version}{row.superseded ? ' · Earlier version' : ''}</small></th><td data-label="Service period">{statementDate(row.cycle.startDate)} – {statementDate(row.cycle.endDate)}</td><td data-label="Amount" className="provider-release-amount">{statementMoney(row.amountCents)}</td><td data-label="Approval"><span className={`provider-approval-status${!row.approval && !row.superseded ? ' awaiting' : ''}`}>{row.approval ? row.approval.method === 'automatic' ? 'Auto-approved' : 'Approved' : row.superseded ? 'Replaced' : 'Awaiting approval'}</span></td><td data-label="Action"><button onClick={() => setSelectedId(row.id)}>Open statement</button></td></tr>)}</tbody></table></div>{!statements.length && <div className="provider-empty"><h3>No statements yet</h3><p>Accounting has not released any VDPs to your portal yet. Your performance is available in the Performance tab.</p></div>}</> : <p role="status">Loading your statements…</p>}</>}
  </section>;
}
