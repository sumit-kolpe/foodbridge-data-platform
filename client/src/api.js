// Thin wrapper around fetch for the FoodBridge API.
// Every call resolves to { data, meta, timing } where timing reports the
// round-trip time, the server's own time (X-Response-Time) and cache status.
const BASE = import.meta.env.VITE_API_URL || '/api';

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function request(method, path, body) {
  const t0 = performance.now();
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('The API is not reachable. Start it with "npm start" in the server folder.', 0);
  }
  const json = await res.json().catch(() => ({}));
  const timing = {
    total: performance.now() - t0,
    server: Number(res.headers.get('X-Response-Time')) || null,
    cache: res.headers.get('X-Cache'),
  };
  if (!res.ok) {
    throw new ApiError(json.error?.message || `Request failed with status ${res.status}`, res.status,
      json.error?.details);
  }
  return { ...json, timing };
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  patch: (path, body) => request('PATCH', path, body),
};

/** Build a query string from an object, skipping empty values. */
export function qs(params) {
  const p = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return p.length ? `?${new URLSearchParams(p).toString()}` : '';
}
