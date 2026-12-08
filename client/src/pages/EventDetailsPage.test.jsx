// Module 2 screens against a fake API, beside the file they test.

import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { tokenStore } from '../api/tokenStore';

// Local wall-clock times, so the tests pass in any time zone.
const at = (date, time) => new Date(`${date}T${time}`).toISOString();

const DAY = '2030-03-12';

const ORGANIZER = { id: 7, fullName: 'Sara Malik', email: 'sara@eventide.pk', role: 'organizer', isActive: true, createdAt: '2026-12-01T10:00:00Z' };

const PARTICIPANT = { id: 4, fullName: 'Hamza Tariq', email: 'hamza@bahria.edu.pk', role: 'participant', isActive: true, createdAt: '2026-12-05T10:00:00Z' };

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

const SUMMARY = {
  id: 11, title: 'Code Sprint', category: 'tech', type: 'team', minTeamSize: 2, maxTeamSize: 3, maxEntries: 20, entriesLeft: 20,
  fee: 1500, prizePool: 50000, startsAt: at(DAY, '09:00'), endsAt: at(DAY, '17:00'), status: 'published', registrationOpen: true,
  organizer: { id: 7, name: 'Sara Malik' }, venue: { name: 'Lab 01', others: 1 },
};

const round = (id, order, name, start, end, venue, criteria = []) => ({
  id, order, name, startsAt: at(DAY, start), endsAt: at(DAY, end), venue: { id: venue.id, name: venue.name }, resultsPublished: false, criteria,
});

const FULL = {
  ...SUMMARY,
  description: 'Solve problems against the clock.',
  rules: 'No internet.',
  seatsNeeded: 60,
  createdAt: '2026-12-01T10:00:00Z',
  rounds: [
    round(31, 1, 'Main', '09:00', '12:00', LAB, [
      { id: 1, name: 'Correctness', maxMarks: 10, weight: 70 },
      { id: 2, name: 'Speed', maxMarks: 10, weight: 30 },
    ]),
    round(32, 2, 'Final', '14:00', '17:00', HALL),
  ],
};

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

describe('event details', () => {
  test('shows rounds with criteria, and asks a visitor to log in to register', async () => {
    mockApi({ ...base, 'GET /events/11': () => [200, { event: FULL }] });
    renderAt('/events/11');
    expect(await screen.findByRole('heading', { name: 'Code Sprint', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Correctness')).toBeInTheDocument(); // first round starts open
    const final = screen.getByRole('button', { name: /Final/ });
    expect(final).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(final);
    expect(screen.getByText('Scoring criteria have not been set yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in to register' })).toBeInTheDocument();
  });

  test('a draft someone else owns reads as not found', async () => {
    loggedInAs(PARTICIPANT, { 'GET /events/12': () => [404, { error: { code: 'NOT_FOUND', message: 'Event not found.' } }] });
    renderAt('/events/12');
    expect(await screen.findByRole('heading', { name: 'Event not found' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  test('its organizer gets a link to manage it', async () => {
    loggedInAs(ORGANIZER, { 'GET /events/11': () => [200, { event: FULL }] });
    renderAt('/events/11');
    expect(await screen.findByRole('link', { name: 'Manage this event' })).toHaveAttribute('href', '/organizer/events/11');
  });
});

