// Shared helpers for page tests from Module 4 on: a fake API behind fetch, a
// logged-in user, and the whole app rendered at a path.
import { vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { tokenStore } from '../api/tokenStore';

export const at = (date, time) => new Date(`${date}T${time}`).toISOString();
export const hoursFromNow = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();

export const USERS = {
  participant: { id: 4, fullName: 'Ali Raza', email: 'ali@bahria.edu.pk', role: 'participant', isActive: true, createdAt: '2026-12-05T10:00:00Z' },
  organizer: { id: 7, fullName: 'Sana Malik', email: 'sana@eventide.pk', role: 'organizer', isActive: true, createdAt: '2026-12-01T10:00:00Z' },
  admin: { id: 1, fullName: 'System Administrator', email: 'admin@eventide.pk', role: 'admin', isActive: true, createdAt: '2026-12-01T10:00:00Z' },
  judge: { id: 12, fullName: 'Dr. Imran Qureshi', email: 'imran@eventide.pk', role: 'judge', isActive: true, createdAt: '2026-12-01T10:00:00Z' },
};

// handlers: { 'GET /path': (body, path) => [status, json, headers?] }.
// Returns the list of calls made; FormData bodies arrive as plain objects.
export function mockApi(handlers) {
  const calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      const method = init.method ?? 'GET';
      const path = url.replace(/^\/api/, '');
      let body;
      if (init.body instanceof FormData) body = Object.fromEntries(init.body.entries());
      else if (init.body) body = JSON.parse(init.body);
      calls.push({ method, path, body });
      const handler = handlers[`${method} ${path.split('?')[0]}`];
      const [status, json, headers] = handler ? handler(body, path) : [404, { error: { code: 'NOT_FOUND', message: 'No route' } }];
      let payload = null;
      if (json instanceof Blob || typeof json === 'string') payload = json;
      else if (json !== null && json !== undefined) payload = JSON.stringify(json);
      return new Response(payload, { status, headers });
    })
  );
  return calls;
}

export function loggedInAs(user, extra = {}, menu = []) {
  tokenStore.set('token-1');
  return mockApi({
    'GET /settings': () => [200, { settings: { seatHoldHours: 48 } }],
    'GET /users/me': () => [200, { user, dashboard: { title: `${user.role} dashboard`, menu } }],
    'GET /notifications': () => [200, { notifications: [], unread: 0 }],
    ...extra,
  });
}

export const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
