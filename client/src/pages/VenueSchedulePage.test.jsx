// Module 2 screens against a fake API, beside the file they test.

import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { tokenStore } from '../api/tokenStore';

// Local wall-clock times, so the tests pass in any time zone.
const at = (date, time) => new Date(`${date}T${time}`).toISOString();

const ORGANIZER = { id: 7, fullName: 'Sara Malik', email: 'sara@eventide.pk', role: 'organizer', isActive: true, createdAt: '2026-12-01T10:00:00Z' };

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

describe('venue schedule', () => {
  test('lists bookings per venue and moves between days', async () => {
    const calls = loggedInAs(ORGANIZER, {
      'GET /venues/schedule': (_, path) => {
        const date = new URLSearchParams(path.split('?')[1]).get('date');
        return [200, { date, timeZone: 'Asia/Karachi', venues: [{ venue: LAB, rounds: [{ roundId: 1, roundName: 'Main', eventId: 11, eventTitle: 'Code Sprint', status: 'published', organizerId: 7, startsAt: at(date, '09:00'), endsAt: at(date, '12:00') }] }] }];
      },
    });
    renderAt('/organizer/venues');
    const lane = await screen.findByRole('list', { name: 'Lab 01 bookings' });
    expect(within(lane).getByRole('link', { name: 'Code Sprint' })).toHaveAttribute('href', '/organizer/events/11');
    const first = new URLSearchParams(calls.at(-1).path.split('?')[1]).get('date');
    await userEvent.click(screen.getByRole('button', { name: 'Next day' }));
    await screen.findByRole('list', { name: 'Lab 01 bookings' });
    const next = new URLSearchParams(calls.at(-1).path.split('?')[1]).get('date');
    expect(new Date(`${next}T12:00`) - new Date(`${first}T12:00`)).toBe(24 * 3600 * 1000);
  });
});

