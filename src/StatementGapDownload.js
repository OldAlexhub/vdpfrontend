import { useState } from 'react';

export default function StatementGapDownload({ statement, gaps }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function download() {
    setBusy(true); setError('');
    try {
      const { downloadStatementGaps } = await import('./statementGapExport');
      await downloadStatementGaps(statement, gaps);
    } catch { setError('The Excel download could not be created. Please try again.'); }
    finally { setBusy(false); }
  }
  return <div className="statement-gap-download">
    <p>Download the details with missing fields highlighted.</p>
    <button type="button" disabled={!statement || busy} onClick={download}>{busy ? 'Preparing Excel…' : 'Download Excel'}</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
