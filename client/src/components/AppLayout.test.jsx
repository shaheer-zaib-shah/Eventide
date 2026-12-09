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

describe('layout and guards', () => {
  test('participant opening an admin page lands on their own home', async () => {
    loggedInAs(PARTICIPANT);
    renderAt('/admin/users');
    expect(await screen.findByRole('heading', { name: 'Welcome, Hamza' })).toBeInTheDocument();
  });

  test('log out clears the session and shows the login page', async () => {
    loggedInAs(PARTICIPANT);
    renderAt('/participant');
    await userEvent.click(await screen.findByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
    expect(screen.queryByText(/session has expired/)).not.toBeInTheDocument(); // a normal logout is not an expiry
  });

  test('token expires mid-session -> login page with the expiry message (FR-UM-09)', async () => {
    loggedInAs(PARTICIPANT, {
      'PATCH /users/me': () => [401, { error: { code: 'AUTH_FAILED', message: 'Your session has expired. Please log in again.', details: { reason: 'TOKEN_EXPIRED' } } }],
    });
    renderAt('/profile');
    const phone = await screen.findByLabelText('Phone');
    await userEvent.clear(phone);
    await userEvent.type(phone, '0312-7654321');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Your session has expired. Please log in again.');
    expect(tokenStore.get()).toBeNull();
  });

  test('a menu page not built yet shows not-found inside the app frame', async () => {
    loggedInAs(PARTICIPANT);
    renderAt('/participant/accommodation'); // Module 9
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });
});

