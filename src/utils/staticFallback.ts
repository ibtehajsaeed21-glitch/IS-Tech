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
    return text && text.length < 300 ? text : fallback;
  } catch {
    return fallback;
  }
}
