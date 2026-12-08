// Module 1 screens against a fake API, beside the file they test.

import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { tokenStore } from '../api/tokenStore';

const SETTINGS = { seatHoldHours: 48 };

const MENUS = {
  participant: [
    { label: 'Dashboard', path: '/participant' },
    { label: 'Browse events', path: '/events' },
    { label: 'My registrations', path: '/participant/registrations' },
    { label: 'Payments', path: '/payments' },
  ],
  admin: [
    { label: 'Dashboard', path: '/admin' },
    { label: 'Users', path: '/admin/users' },
    { label: 'Settings', path: '/admin/settings' },
  ],
};

const ADMIN = { id: 1, fullName: 'System Administrator', email: 'admin@eventide.pk', role: 'admin', gender: null, phone: null, isActive: true, createdAt: '2026-12-01T10:00:00Z' };

const dash = (role) => ({ title: `${role} dashboard`, menu: MENUS[role] });

// handlers: { 'GET /users/me': (body, url) => [status, json] }; matched on method + path before "?".
function mockApi(handlers) {
  const calls = [];
  const fetchMock = vi.fn(async (url, init = {}) => {
    const method = init.method ?? 'GET';
    const path = url.replace(/^\/api/, '');
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    const handler = handlers[`${method} ${path.split('?')[0]}`];
    const [status, json] = handler ? handler(body, path) : [404, { error: { code: 'NOT_FOUND', message: 'No route' } }];
    return new Response(json === null ? null : JSON.stringify(json), { status });
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const base = { 'GET /settings': () => [200, { settings: SETTINGS }] };

function loggedInAs(user, extra = {}) {
  tokenStore.set('token-1');
  return mockApi({ ...base, 'GET /users/me': () => [200, { user, dashboard: dash(user.role) }], ...extra });
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('admin settings', () => {
  test('shows only the seat-hold time (no event dates) and saves it', async () => {
    const calls = loggedInAs(ADMIN, { 'PUT /settings': (body) => [200, { settings: body }] });
    renderAt('/admin/settings');
    const hours = await screen.findByLabelText('Hold a seat for (hours)');
    expect(hours).toHaveValue(48);
    expect(screen.queryByLabelText(/Starts on|Ends on/)).not.toBeInTheDocument();
    await userEvent.clear(hours);
    await userEvent.type(hours, '24');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT').body).toEqual({ seatHoldHours: 24 });
  });

  test('a value the server refuses shows its message under the field', async () => {
    loggedInAs(ADMIN, {
      'PUT /settings': () => [400, { error: { code: 'VALIDATION_FAILED', message: 'seatHoldHours: must be at most 168 hours', details: { field: 'seatHoldHours', fields: { seatHoldHours: 'must be at most 168 hours' } } } }],
    });
    renderAt('/admin/settings');
    const hours = await screen.findByLabelText('Hold a seat for (hours)');
    await userEvent.clear(hours);
    await userEvent.type(hours, '500');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('must be at most 168 hours')).toBeInTheDocument();
  });
});

