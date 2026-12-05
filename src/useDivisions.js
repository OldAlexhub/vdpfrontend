import { useEffect, useRef, useState } from 'react';
import { api } from './api';

export default function useDivisions(onSessionExpired) {
  const [directory, setDirectory] = useState({ divisions: [], refreshedAt: null, loaded: false });
  const [refreshing, setRefreshing] = useState(true);
  const [error, setError] = useState('');
  const refreshRef = useRef(null);

  useEffect(() => {
    let active = true;
    let pending = false;
    let controller;

    async function refresh() {
      if (pending || !active) return;
      pending = true;
      controller = new AbortController();
      setRefreshing(true);
      try {
        const result = await api('/staff/divisions', { signal: controller.signal });
        if (!Array.isArray(result.divisions)) throw new Error('The division directory is temporarily unavailable.');
        if (active) {
          setDirectory({ divisions: result.divisions, refreshedAt: result.refreshedAt, loaded: true });
          setError('');
        }
      } catch (failure) {
        if (!active || failure.name === 'AbortError') return;
        if (failure.status === 401) {
          onSessionExpired();
        } else {
          setError(failure.message);
        }
      } finally {
        pending = false;
        if (active) setRefreshing(false);
      }
    }

    function refreshWhenVisible() {
      if (document.visibilityState !== 'hidden') refresh();
    }

    refreshRef.current = refresh;
    refresh();
    const interval = window.setInterval(refreshWhenVisible, 30000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      controller?.abort();
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      refreshRef.current = null;
    };
  }, [onSessionExpired]);

  return { ...directory, refreshing, error, refresh: () => refreshRef.current?.() };
}
