// Keep new-tab PDFs under the frontend's top-level site so the browser sends
// the same partitioned session used by the workspace. Only document GETs fit.
export function documentLocation(source) {
  if (typeof source !== 'string') throw new Error('This document link is invalid.');
  const match = source.match(/^(\/[^?#]+)(\?version=\d+)?(#page=[1-9]\d*)?$/);
  const path = match?.[1].replace(/^\/api\//, '/');
  const id = '[A-Za-z0-9_-]+';
  const allowed = [
    /^\/staff\/pay-cycles\/source$/,
    new RegExp(`^/staff/divisions/${id}/calculation-engine/documents/${id}$`),
    new RegExp(`^/staff/divisions/${id}/contracting/templates/${id}/pdf$`),
    new RegExp(`^/staff/divisions/${id}/contracting/contracts/${id}/documents/${id}/pdf$`),
    new RegExp(`^/contract-sign/[A-Za-z0-9_-]{43}/documents/${id}/pdf$`),
  ];
  if (!path || !allowed.some(pattern => pattern.test(path))) throw new Error('This document link is invalid.');
  return { path: path + (match[2] || ''), fragment: match[3] || '' };
}

export function documentUrl(source) {
  const { path, fragment } = documentLocation(source);
  return `/document?source=${encodeURIComponent(path)}${fragment}`;
}
