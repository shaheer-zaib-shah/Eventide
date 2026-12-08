// Module 2 screens against a fake API, beside the file they test.

import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { tokenStore } from '../api/tokenStore';

const ADMIN = { id: 1, fullName: 'System Administrator', email: 'admin@eventide.pk', role: 'admin', isActive: true, createdAt: '2026-12-01T10:00:00Z' };

const MENUS = {
  organizer: [
    { label: 'Dashboard', path: '/organizer' },
    { label: 'My events', path: '/organizer/events' },
    { label: 'Venue schedule', path: '/organizer/venues' },
  ],
  participant: [
    { label: 'Dashboard', path: '/participant' },
    { label: 'Browse events', path: '/events' },
  ],
  admin: [
    { label: 'Dashboard', path: '/admin' },
    { label: 'Venues', path: '/admin/venues' },
  ],
};

const LAB = { id: 2, name: 'Lab 01', type: 'lab', capacity: 60, location: 'Block B', facilities: ['Projector', 'Wi-Fi'], isArchived: false };

const HALL = { id: 1, name: 'Main Auditorium', type: 'auditorium', capacity: 400, location: 'Block A', facilities: [], isArchived: false };

function mockApi(handlers) {
  const calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      const method = init.method ?? 'GET';
      const path = url.replace(/^\/api/, '');
      const body = init.body ? JSON.parse(init.body) : undefined;
      calls.push({ method, path, body });
      const handler = handlers[`${method} ${path.split('?')[0]}`];
      const [status, json] = handler ? handler(body, path) : [404, { error: { code: 'NOT_FOUND', message: 'No route' } }];
      return new Response(json === null ? null : JSON.stringify(json), { status });
    })
  );
  return calls;
}

const base = { 'GET /settings': () => [200, { settings: { seatHoldHours: 48 } }] };

function loggedInAs(user, extra = {}) {
  tokenStore.set('token-1');
  return mockApi({ ...base, 'GET /users/me': () => [200, { user, dashboard: { title: 'x', menu: MENUS[user.role] } }], ...extra });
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

describe('admin venues (FR-EV-08)', () => {
  test('a venue with upcoming bookings cannot be deleted', async () => {
    loggedInAs(ADMIN, {
      'GET /venues': () => [200, { venues: [HALL, LAB] }],
      'DELETE /venues/2': () => [409, { error: { code: 'CONFLICT', message: 'Lab 01 has 2 upcoming bookings and cannot be deleted. Move or cancel them first.' } }],
    });
    renderAt('/admin/venues');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Lab 01' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Lab 01 has 2 upcoming bookings');
  });

  test('a venue used only in the past is archived', async () => {
    loggedInAs(ADMIN, { 'GET /venues': () => [200, { venues: [HALL, LAB] }], 'DELETE /venues/1': () => [200, { archived: true }] });
    renderAt('/admin/venues');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Main Auditorium' }));
    expect(await screen.findByText(/Main Auditorium was used by past events, so it was archived/)).toBeInTheDocument();
  });

  test('adding a venue sends facilities as a list', async () => {
    const calls = loggedInAs(ADMIN, {
      'GET /venues': () => [200, { venues: [HALL] }],
      'POST /venues': (body) => [201, { venue: { id: 9, isArchived: false, ...body } }],
    });
    renderAt('/admin/venues');
    await userEvent.click(await screen.findByRole('button', { name: 'Add venue' }));
    await userEvent.type(screen.getByLabelText('Name'), 'Lab 03');
    await userEvent.selectOptions(screen.getByLabelText('Type'), 'lab');
    await userEvent.type(screen.getByLabelText(/Capacity/), '45');
    await userEvent.type(screen.getByLabelText('Location'), 'Block C');
    await userEvent.type(screen.getByLabelText(/Facilities/), 'Projector, Wi-Fi');
    await userEvent.click(screen.getByRole('button', { name: 'Add venue' }));
    expect(await screen.findByText('Lab 03 added.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST').body).toEqual({ name: 'Lab 03', type: 'lab', capacity: 45, location: 'Block C', facilities: ['Projector', 'Wi-Fi'] });
  });
});

