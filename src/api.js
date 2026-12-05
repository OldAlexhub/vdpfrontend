export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch('/api' + path, {
      credentials: 'same-origin',
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('We could not connect to Compass Finance. Check that the local server is running, then try again.');
  }
  if (response.status === 204) return null;
  let result;
  try { result = await response.json(); } catch {
    throw new Error('The Compass Finance server is unavailable. Start the local server and try again.');
  }
  if (!response.ok) {
    const error = new Error(result.message || 'Unable to complete your request. Please try again.');
    error.status = response.status;
    throw error;
  }
  return result;
}
