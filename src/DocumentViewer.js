import { useEffect, useState } from 'react';
import { apiCredentials, apiUrl } from './api';
import { documentLocation } from './documents';
import './DocumentViewer.css';

export default function DocumentViewer() {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const source = new URLSearchParams(window.location.search).get('source');
  const fragment = /^#page=[1-9]\d*$/.test(window.location.hash) ? window.location.hash : '';
  useEffect(() => {
    document.title = 'Document | Compass Finance';
    const controller = new AbortController();
    let objectUrl;
    async function load() {
      try {
        const { path } = documentLocation(source);
        const response = await fetch(apiUrl(path), { credentials: apiCredentials, signal: controller.signal, headers: { Accept: 'application/pdf' }, redirect: 'error', referrerPolicy: 'no-referrer' });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(response.status === 401 ? 'Please sign in to Compass Finance, then reopen this document.' : result.message || 'This document is unavailable.');
        }
        if (response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/pdf') throw new Error('The server did not return a PDF document. Please try again shortly.');
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl + fragment);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof TypeError ? 'We could not connect to Compass Finance. Please try again shortly.' : failure.message);
      }
    }
    load();
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [source, fragment]);

  return <main className="document-viewer">
    <header><strong>Compass Finance document</strong>{url && <a href={url} download="Compass Finance document.pdf">Download PDF</a>}<a href="/" target="_blank" rel="noreferrer">Open Compass Finance</a></header>
    {error ? <p role="alert">{error}</p> : url ? <iframe title="PDF document" src={url} /> : <p role="status">Opening document…</p>}
  </main>;
}
