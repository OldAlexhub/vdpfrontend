const configuredUrl = (process.env.REACT_APP_API_URL?.trim() || process.env.REACT_APP_API_BASE_URL?.trim() || '').replace(/\/+$/, '');
const configuredBase = configuredUrl && (configuredUrl.endsWith('/api') ? configuredUrl : `${configuredUrl}/api`);
export const apiUrl = path => `${configuredBase || '/api'}${path}`;
export const apiCredentials = configuredBase ? 'include' : 'same-origin';

// A login response alone does not prove the browser retained the session.
// Check the next authenticated request before showing any account workspace.
export async function confirmSession(expectedUser) {
  const result = await api('/auth/session');
  if (!expectedUser?.id || result.user?.id !== expectedUser.id || result.user?.role !== expectedUser.role) {
    const error = new Error('We could not keep you signed in. Please sign in again. If this repeats, check that cookies are allowed for Compass Finance.');
    error.status = 401;
    throw error;
  }
  return result.user;
}

export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(apiUrl(path), {
      credentials: apiCredentials,
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('We could not connect to Compass Finance. Please try again shortly.');
  }
  if (response.status === 204) return null;
  let result;
  try { result = await response.json(); } catch {
    throw new Error('The Compass Finance server is unavailable. Please try again shortly.');
  }
  if (!response.ok) {
    const error = new Error(result.message || 'Unable to complete your request. Please try again.');
    error.status = response.status;
    throw error;
  }
  return result;
}
