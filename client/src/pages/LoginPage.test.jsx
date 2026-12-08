// Module 1 screens against a fake API, beside the file they test.

import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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

describe('login', () => {
  test('"/" without a session shows the login page', async () => {
    mockApi(base);
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  test('right credentials -> role home with the role menu', async () => {
    const calls = mockApi({
      ...base,
      'POST /auth/login': () => [200, { token: 't', user: PARTICIPANT, dashboard: dash('participant') }],
    });
    renderAt('/login');
    await userEvent.type(screen.getByLabelText('Email'), 'hamza@bahria.edu.pk');
    await userEvent.type(screen.getByLabelText('Password'), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'Welcome, Hamza' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Browse events' })).toHaveAttribute('href', '/events');
    expect(screen.queryByText(/NASCON|convention/i)).not.toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST').body).toEqual({ email: 'hamza@bahria.edu.pk', password: 'secret123' });
    expect(tokenStore.get()).toBe('t');
  });

  test('wrong password -> the server message in an alert, password cleared', async () => {
    mockApi({ ...base, 'POST /auth/login': () => [401, { error: { code: 'AUTH_FAILED', message: 'Invalid email or password' } }] });
    renderAt('/login');
    await userEvent.type(screen.getByLabelText('Email'), 'x@y.pk');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-pass1');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });
});

