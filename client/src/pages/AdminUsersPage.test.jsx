// Module 1 screens against a fake API, beside the file they test.

import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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

const PARTICIPANT = {
  id: 4, fullName: 'Hamza Tariq', email: 'hamza@bahria.edu.pk', role: 'participant', gender: 'male',
  phone: '0300-1234567', university: 'Bahria University', isActive: true, createdAt: '2026-12-05T10:00:00Z',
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

describe('admin users', () => {
  test('lists users, marks the admin as "You", and deactivates a user', async () => {
    const calls = loggedInAs(ADMIN, {
      'GET /users': () => [200, { users: [ADMIN, PARTICIPANT], page: 1, pageSize: 20, total: 2 }],
      'PATCH /users/4/status': (body) => [200, { user: { ...PARTICIPANT, isActive: body.isActive } }],
    });
    renderAt('/admin/users');
    const row = (await screen.findByText('Hamza Tariq', { selector: '.cell-name' })).closest('tr');
    expect(within(screen.getByText('System Administrator', { selector: '.cell-name' }).closest('tr')).getByText('You')).toBeInTheDocument();
    expect(screen.getByText('Showing 1–2 of 2 users')).toBeInTheDocument();

    await userEvent.click(within(row).getByRole('button', { name: 'Deactivate Hamza Tariq' }));
    expect(await within(row).findByText('Inactive')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ isActive: false });
  });

  test('filters are sent as query parameters', async () => {
    const calls = loggedInAs(ADMIN, { 'GET /users': () => [200, { users: [], page: 1, pageSize: 20, total: 0 }] });
    renderAt('/admin/users');
    await userEvent.selectOptions(await screen.findByLabelText('Role'), 'judge');
    await waitFor(() => expect(calls.some((c) => c.path.startsWith('/users?') && c.path.includes('role=judge'))).toBe(true));
    expect(await screen.findByText('No users match these filters.')).toBeInTheDocument();
  });

  test('creating a judge sends the staff form', async () => {
    const created = { ...PARTICIPANT, id: 9, role: 'judge', fullName: 'Dr. Imran Malik' };
    const calls = loggedInAs(ADMIN, {
      'GET /users': () => [200, { users: [ADMIN], page: 1, pageSize: 20, total: 1 }],
      'POST /users': () => [201, { user: created }],
    });
    renderAt('/admin/users');
    await userEvent.click(await screen.findByRole('button', { name: /New organizer or judge/ }));
    const form = screen.getByRole('region', { name: 'New staff account' });
    await userEvent.selectOptions(within(form).getByLabelText('Role'), 'judge');
    await userEvent.type(within(form).getByLabelText('Full name'), 'Dr. Imran Malik');
    await userEvent.type(within(form).getByLabelText('Email'), 'imran@bahria.edu.pk');
    await userEvent.type(within(form).getByLabelText('First password'), 'judge12345');
    await userEvent.click(within(form).getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Judge account created for Dr. Imran Malik.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST').body).toEqual({
      role: 'judge', fullName: 'Dr. Imran Malik', email: 'imran@bahria.edu.pk', password: 'judge12345',
    });
  });
});

