import { useEffect, useRef, useState } from 'react';
import { api } from './api';

export const STATEMENT_REFRESH_MS = 60000;
const empty = { key: '', data: null, loading: false, error: '', checkedAt: null };

// Current statements refresh from the existing read API. Historical snapshots
// are fetched once and never replaced by a background calculation.
export default function useStatement({ base, providerId, payeeType = 'provider', cycleId, scheduleId, savedId, ready, pause, onSessionExpired }) {
  const [state, setState] = useState(empty);
  const [revision, setRevision] = useState(0);
  const auth = useRef(onSessionExpired);
  auth.current = onSessionExpired;
  const path = savedId ? `${base}/statements/${encodeURIComponent(savedId)}` : ready
    ? `${base}/statements/preview?${new URLSearchParams({ providerId, ...(payeeType === 'operator' ? { payeeType } : {}), cycleId, scheduleId })}` : '';

  useEffect(() => {
    if (!path) return;
    let disposed = false, inFlight = false, timer, controller, lastAttempt = 0;
    const schedule = () => { clearTimeout(timer); if (!disposed && !savedId) timer = setTimeout(() => load(), STATEMENT_REFRESH_MS); };
    async function load(force = false) {
      if (disposed || inFlight) return;
      if (pause.current || (!force && (document.visibilityState === 'hidden' || Date.now() - lastAttempt < 5000))) { schedule(); return; }
      inFlight = true; lastAttempt = Date.now(); controller = new AbortController(); clearTimeout(timer);
      setState((previous) => ({ ...(previous.key === path ? previous : empty), key: path, loading: true, error: '' }));
      try {
        const data = await api(path, { signal: controller.signal });
        if (!disposed) setState({ key: path, data, loading: false, error: '', checkedAt: new Date() });
      } catch (error) {
        if (disposed || error.name === 'AbortError') return;
        if (error.status === 401) { disposed = true; auth.current?.(); }
        else setState((previous) => ({ ...previous, loading: false, error: error.message }));
      } finally { inFlight = false; schedule(); }
    }
    // Allow consecutive selector changes to settle before starting expensive reads.
    timer = setTimeout(() => load(true), 150);
    const onFocus = () => { if (document.visibilityState !== 'hidden') load(); };
    if (!savedId) {
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onFocus);
    }
    return () => { disposed = true; clearTimeout(timer); controller?.abort(); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); };
  }, [path, savedId, revision, pause]);

  return { ...(state.key === path ? state : { ...empty, loading: !!path }), key: path, refresh: () => setRevision((value) => value + 1) };
}
