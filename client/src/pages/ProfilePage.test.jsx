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

const PARTICIPANT = {
  id: 4, fullName: 'Hamza Tariq', email: 'hamza@bahria.edu.pk', role: 'participant', gender: 'male',
  phone: '0300-1234567', university: 'Bahria University', isActive: true, createdAt: '2026-12-05T10:00:00Z',
};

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

describe('profile', () => {
  test('shows fixed facts and saves only changed fields', async () => {
    const calls = loggedInAs(PARTICIPANT, {
      'PATCH /users/me': (body) => [200, { user: { ...PARTICIPANT, ...body } }],
    });
    renderAt('/profile');
    expect(await screen.findByText('hamza@bahria.edu.pk')).toBeInTheDocument();
    const phone = screen.getByLabelText('Phone');
    await userEvent.clear(phone);
    await userEvent.type(phone, '0312-7654321');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Profile saved')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ phone: '0312-7654321' });
  });

  test('new passwords that differ are caught before calling the server', async () => {
    const calls = loggedInAs(PARTICIPANT);
    renderAt('/profile');
    await userEvent.type(await screen.findByLabelText('Current password'), 'secret123');
    await userEvent.type(screen.getByLabelText('New password'), 'newsecret1');
    await userEvent.type(screen.getByLabelText('Repeat new password'), 'newsecret2');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(screen.getByText('The new passwords do not match.')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/users/me/password')).toBe(false);
  });

  test('wrong current password -> message under that field', async () => {
    loggedInAs(PARTICIPANT, {
      'POST /users/me/password': () => [400, { error: { code: 'VALIDATION_FAILED', message: 'Current password is incorrect.', details: { field: 'currentPassword' } } }],
    });
    renderAt('/profile');
    await userEvent.type(await screen.findByLabelText('Current password'), 'wrong-pass1');
    await userEvent.type(screen.getByLabelText('New password'), 'newsecret1');
    await userEvent.type(screen.getByLabelText('Repeat new password'), 'newsecret1');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Current password is incorrect.')).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toHaveAttribute('aria-invalid', 'true');
  });
});

