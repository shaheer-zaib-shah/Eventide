// The only place the React app talks HTTP to the server.
// - adds the JWT (Authorization: Bearer ...)
// - sends JSON, or FormData for uploads
// - turns every non-2xx response and network failure into an ApiError
// - on 401 clears the token and notifies the app (session expired)
import { ApiError } from './ApiError';
import { tokenStore } from './tokenStore';

const BASE_URL = '/api';
const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

async function readJson(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function apiRequest(path, { method = 'GET', body, signal } = {}) {
  const headers = { Accept: 'application/json' };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload;
  if (body instanceof FormData) {
    payload = body; // browser sets the multipart boundary itself
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, { method, headers, body: payload, signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'You appear to be offline. Check your connection and try again.',
    });
  }

  const data = await readJson(response);
  if (response.ok) return data;
  throw failure(response, data, token);
}

// A non-2xx response as an ApiError; a 401 also ends the session.
function failure(response, data, token) {
  const info = data?.error ?? {};
  const error = new ApiError({
    status: response.status,
    code: info.code ?? `HTTP_${response.status}`,
    message: info.message ?? GENERIC_MESSAGE,
    details: info.details ?? null,
    requestId: info.requestId ?? null,
  });
  if (response.status === 401 && token) {
    tokenStore.clear();
    tokenStore.notifyUnauthorized(error);
  }
  return error;
}

// A file from the API (e.g. a CSV export): { blob, fileName }.
export async function apiDownload(path) {
  const token = tokenStore.get();
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'You appear to be offline. Check your connection and try again.' });
  }
  if (!response.ok) throw failure(response, await readJson(response), token);
  const fileName = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? 'download';
  return { blob: await response.blob(), fileName };
}

export const api = {
  get: (path, options) => apiRequest(path, { ...options, method: 'GET' }),
  post: (path, body, options) => apiRequest(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => apiRequest(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => apiRequest(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => apiRequest(path, { ...options, method: 'DELETE' }),
};
