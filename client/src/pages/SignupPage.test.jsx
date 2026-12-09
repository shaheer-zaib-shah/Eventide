// Module 1 screens against a fake API, beside the file they test.

import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';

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

describe('sign-up', () => {
  test('choosing Sponsor swaps university/gender for company name', async () => {
    mockApi(base);
    renderAt('/signup');
    expect(screen.getByLabelText('University')).toBeInTheDocument();
    expect(screen.queryByLabelText('Company name')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /Sponsor/ }));
    expect(screen.getByLabelText('Company name')).toBeInTheDocument();
    expect(screen.queryByLabelText('University')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Gender' })).not.toBeInTheDocument();
  });

  test('field errors from the server appear under their fields', async () => {
    mockApi({
      ...base,
      'POST /auth/signup': () => [400, {
        error: { code: 'VALIDATION_FAILED', message: 'Some fields are invalid.', details: { field: 'password', fields: { password: 'must be at least 8 characters', university: 'is required' } } },
      }],
    });
    renderAt('/signup');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('must be at least 8 characters')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('is required')).toBeInTheDocument();
  });

  test('participant sign-up sends only participant fields, then logs in', async () => {
    const calls = mockApi({
      ...base,
      'POST /auth/signup': () => [201, { user: PARTICIPANT }],
      'POST /auth/login': () => [200, { token: 't', user: PARTICIPANT, dashboard: dash('participant') }],
    });
    renderAt('/signup');
    await userEvent.type(screen.getByLabelText('Full name'), 'Hamza Tariq');
    await userEvent.type(screen.getByLabelText('Email'), 'hamza@bahria.edu.pk');
    await userEvent.type(screen.getByLabelText('Password'), 'secret123');
    await userEvent.click(screen.getByRole('radio', { name: 'Male' }));
    await userEvent.type(screen.getByLabelText('University'), 'Bahria University');
    await userEvent.type(screen.getByLabelText('Phone'), '0300-1234567');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Welcome, Hamza' })).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/auth/signup').body).toEqual({
      role: 'participant', fullName: 'Hamza Tariq', email: 'hamza@bahria.edu.pk', password: 'secret123',
      gender: 'male', university: 'Bahria University', phone: '0300-1234567',
    });
  });
});

