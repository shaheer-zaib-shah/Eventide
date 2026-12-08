// Module 1 screens against a fake API (the real API is covered by the server tests).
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
    renderAt('/payments');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });
});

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
