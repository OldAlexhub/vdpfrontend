import { render, screen, waitFor } from '@testing-library/react';
import DocumentViewer from './DocumentViewer';
import { documentLocation, documentUrl } from './documents';

beforeEach(() => {
  window.history.replaceState({}, '', documentUrl('/api/staff/divisions/division/calculation-engine/documents/source#page=3'));
  URL.createObjectURL = jest.fn().mockReturnValue('blob:fixture-document');
  URL.revokeObjectURL = jest.fn();
});
afterEach(() => { window.history.replaceState({}, '', '/'); jest.restoreAllMocks(); });

test('new-tab documents fetch with the workspace credentials, retain the source page and release PDF bytes on close', async () => {
  const blob = new Blob(['fixture-pdf'], { type: 'application/pdf' });
  global.fetch = jest.fn().mockResolvedValue({ ok: true, headers: new Headers({ 'Content-Type': 'application/pdf' }), blob: async () => blob });
  const { unmount } = render(<DocumentViewer />);
  expect(await screen.findByTitle('PDF document')).toHaveAttribute('src', 'blob:fixture-document#page=3');
  expect(screen.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('download', 'Compass Finance document.pdf');
  expect(global.fetch).toHaveBeenCalledWith('/api/staff/divisions/division/calculation-engine/documents/source', expect.objectContaining({ credentials: 'same-origin', redirect: 'error', referrerPolicy: 'no-referrer' }));
  expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
  unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fixture-document');
});

test.each([
  [401, 'Please sign in to Compass Finance'],
  [403, 'This division is outside your assigned access.'],
  [503, 'The source document changed and needs review.'],
])('document access errors remain visible without opening bytes (%s)', async (status, message) => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status, json: async () => ({ message }) });
  render(<DocumentViewer />);
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test('a frontend fallback page is not presented as an authorized PDF', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, headers: new Headers({ 'Content-Type': 'text/html' }) });
  render(<DocumentViewer />);
  expect(await screen.findByRole('alert')).toHaveTextContent('did not return a PDF');
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test('closing while a document is loading aborts its request', async () => {
  global.fetch = jest.fn().mockImplementation(() => new Promise(() => {}));
  const { unmount } = render(<DocumentViewer />);
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  const signal = global.fetch.mock.calls[0][1].signal;
  unmount();
  expect(signal.aborted).toBe(true);
});

test.each(['https://other.example/api/staff/pay-cycles/source', '//other.example/pdf', '/auth/logout', '/staff/users', '/staff/../auth/session', '/staff/pay-cycles/source?redirect=https://other.example', '/staff/pay-cycles/source#script', null])('document links refuse arbitrary locations: %s', source => {
  expect(() => documentLocation(source)).toThrow('invalid');
});

test('invalid viewer URLs make no request', async () => {
  window.history.replaceState({}, '', '/document?source=https://other.example/pdf');
  global.fetch = jest.fn();
  render(<DocumentViewer />);
  expect(await screen.findByRole('alert')).toHaveTextContent('invalid');
  expect(global.fetch).not.toHaveBeenCalled();
});

test.each([
  '/staff/pay-cycles/source',
  '/staff/divisions/division/contracting/templates/template/pdf',
  '/staff/divisions/division/contracting/contracts/contract/documents/document/pdf?version=2',
  `/contract-sign/${'a'.repeat(43)}/documents/document/pdf?version=3`,
])('authorized document routes retain their query: %s', source => {
  expect(documentLocation('/api' + source)).toEqual({ path: source, fragment: '' });
  expect(documentUrl(source)).toBe('/document?source=' + encodeURIComponent(source));
});
