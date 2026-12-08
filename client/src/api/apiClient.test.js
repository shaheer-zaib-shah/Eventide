import { describe, expect, test, vi } from 'vitest';
import { api } from './apiClient';
import { ApiError } from './ApiError';
import { tokenStore } from './tokenStore';

function mockFetch(status, body) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(body === undefined ? '' : JSON.stringify(body)),
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('apiClient', () => {
  test('GET returns parsed JSON from /api', async () => {
    const fetchMock = mockFetch(200, { status: 'ok' });
    await expect(api.get('/health')).resolves.toEqual({ status: 'ok' });
    expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.objectContaining({ method: 'GET' }));
  });

  test('sends the JWT as a Bearer header when logged in', async () => {
    tokenStore.set('abc.def.ghi');
    const fetchMock = mockFetch(200, {});
    await api.get('/me');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer abc.def.ghi');
  });

  test('POST sends a JSON body', async () => {
    const fetchMock = mockFetch(201, { id: 1 });
    await api.post('/events', { title: 'Hackathon' });
    const options = fetchMock.mock.calls[0][1];
    expect(options.headers['Content-Type']).toBe('application/json');
    expect(options.body).toBe('{"title":"Hackathon"}');
  });

  test('FormData is sent as-is (uploads)', async () => {
    const fetchMock = mockFetch(201, {});
    const form = new FormData();
    form.append('receipt', 'file');
    await api.post('/payments', form);
    const options = fetchMock.mock.calls[0][1];
    expect(options.body).toBe(form);
    expect(options.headers['Content-Type']).toBeUndefined();
  });

  test('error response becomes an ApiError with field errors', async () => {
    mockFetch(409, {
      error: {
        code: 'CONFLICT',
        message: 'Lab 01 is booked 09:00–12:00 by Speed Programming.',
        details: { field: 'startsAt' },
        requestId: 'b7f2c1',
      },
    });
    const error = await api.post('/events', {}).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(409);
    expect(error.code).toBe('CONFLICT');
    expect(error.requestId).toBe('b7f2c1');
    expect(error.fieldErrors).toEqual({ startsAt: 'Lab 01 is booked 09:00–12:00 by Speed Programming.' });
  });

  test('error without a JSON body gets a generic message', async () => {
    mockFetch(502);
    const error = await api.get('/health').catch((e) => e);
    expect(error.status).toBe(502);
    expect(error.message).toBe('Something went wrong. Please try again.');
  });

  test('network failure -> offline ApiError (status 0)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = await api.get('/health').catch((e) => e);
    expect(error.isNetworkError).toBe(true);
    expect(error.message).toMatch(/offline/);
  });

  test('401 with a token clears it and notifies the app (session expired)', async () => {
    tokenStore.set('expired.token');
    const listener = vi.fn();
    const unsubscribe = tokenStore.onUnauthorized(listener);
    mockFetch(401, { error: { code: 'AUTH_FAILED', message: 'Please log in.' } });
    await api.get('/me').catch(() => {});
    expect(tokenStore.get()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  test('401 on a login attempt (no token) does not fire session expiry', async () => {
    const listener = vi.fn();
    const unsubscribe = tokenStore.onUnauthorized(listener);
    mockFetch(401, { error: { code: 'AUTH_FAILED', message: 'Invalid email or password' } });
    const error = await api.post('/auth/login', {}).catch((e) => e);
    expect(error.message).toBe('Invalid email or password');
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});
