/**
 * Server API client helper.
 * All database operations run server-side via Netlify Functions (/api/* -> /.netlify/functions/api/*)
 * or Express in local development, connected to Google Sheets.
 */
export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const nativeFetch = globalThis.fetch.bind(globalThis);
  return nativeFetch(input, init);
}

export async function readApiError(res: Response, fallback = 'Request failed. Please try again.'): Promise<string> {
  try {
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json')) {
      const data = (await res.json()) as { error?: string; message?: string };
      return data.error || data.message || fallback;
    }
    const text = await res.text();
    if (text.trim().toLowerCase().startsWith('<!doctype') || text.trim().startsWith('<html')) {
      return 'Server API endpoint returned HTML instead of JSON. Ensure Netlify Functions are deployed and /api/* routes are active.';
    }
    return text && text.length < 300 ? text : fallback;
  } catch {
    return fallback;
  }
}

export async function readApiJson<T = Record<string, unknown>>(
  res: Response,
  fallback = 'Unexpected server response. Please try again.'
): Promise<T> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  if (ct.includes('text/html') || text.trim().toLowerCase().startsWith('<!doctype') || text.trim().startsWith('<html')) {
    throw new Error(
      'API route returned HTML instead of JSON. Verify Netlify Functions deployment and API redirects.'
    );
  }
  try {
    return (text ? JSON.parse(text) : {}) as T;
  } catch {
    throw new Error(fallback);
  }
}
