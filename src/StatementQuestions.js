import { useEffect, useState } from 'react';
import { api } from './api';
import { statementDate } from './StatementDocument';

export default function StatementQuestions({ base, provider = false, canReply = true, stream, revision = 0, onRefreshCycle, onSessionExpired }) {
  const [questions, setQuestions] = useState([]), [selectedId, setSelectedId] = useState('');
  const [reload, setReload] = useState(0), [message, setMessage] = useState(''), [resolve, setResolve] = useState(false);
  const [error, setError] = useState(''), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => api(base + '/statement-questions', { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) { setQuestions(data.questions || []); setError(''); setLoading(false); }
    }).catch(failure => { if (!controller.signal.aborted) { if (failure.status === 401) onSessionExpired?.(); else setError(failure.message); setLoading(false); } });
    load(); const timer = setInterval(load, 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [base, reload, revision, onSessionExpired]);
  const visible = questions.filter(row => !stream || row.stream === stream);
  const selected = visible.find(row => row.id === selectedId);
  async function reply(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await api(`${base}/statement-questions/${selected.id}/replies`, { method: 'POST', body: JSON.stringify({ message, expectedVersion: selected.version, ...(!provider ? { status: resolve ? 'resolved' : 'awaiting_provider' } : {}) }) });
      setMessage(''); setResolve(false); setReload(value => value + 1);
    } catch (failure) { setError(failure.message); setReload(value => value + 1); }
    finally { setBusy(false); }
  }
  return <section className="vdp-conversations" aria-label="VDP questions">
    <div className="vdp-toolbar"><h3>Questions & answers</h3><button onClick={() => setReload(value => value + 1)}>Refresh questions</button></div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {loading && <p role="status">Loading questions…</p>}
    {selected ? <><button className="vdp-back" onClick={() => { setSelectedId(''); setMessage(''); setResolve(false); }}>← All questions</button>
      <header className="vdp-question-heading"><h4>{selected.subject}</h4><p>{selected.providerName} · {selected.aspect} · {statementDate(selected.cycle.startDate)} – {statementDate(selected.cycle.endDate)} · VDP v{selected.statementVersion}</p><span>{selected.status.replaceAll('_', ' ')}</span></header>
      <ol className="vdp-message-list">{selected.messages.map(row => <li key={row.id}><div><strong>{row.by.name}</strong><span>{row.by.role === 'provider' ? 'Provider' : 'Accounting'} · {new Date(row.at).toLocaleString()}</span></div><p>{row.body}</p></li>)}</ol>
      {canReply && <form className="vdp-reply" onSubmit={reply}><label>Your reply<textarea required maxLength="4000" value={message} onChange={event => setMessage(event.target.value)} /></label>{!provider && <label className="vdp-check"><input type="checkbox" checked={resolve} onChange={event => setResolve(event.target.checked)} />Mark this question resolved with my reply</label>}<button disabled={busy}>{busy ? 'Sending…' : 'Send reply'}</button></form>}
      {!provider && onRefreshCycle && <button className="vdp-refresh-source" onClick={() => onRefreshCycle(selected.cycle.id)}>Refresh calculations for this cycle</button>}
    </> : <div className="vdp-question-list">{visible.map(row => <button key={row.id} onClick={() => { setSelectedId(row.id); setMessage(''); setResolve(false); }}><strong>{row.subject}</strong><span>{row.providerName} · {row.aspect} · {statementDate(row.cycle.startDate)} · v{row.statementVersion}</span><small>{row.status.replaceAll('_', ' ')} · {row.messages.length} messages</small></button>)}{!loading && !visible.length && <p>No questions yet.</p>}</div>}
  </section>;
}
