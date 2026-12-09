// Module 2 screens against a fake API, beside the file they test.

import { describe, expect, test, vi, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { tokenStore } from '../api/tokenStore';

// Local wall-clock times, so the tests pass in any time zone.
const at = (date, time) => new Date(`${date}T${time}`).toISOString();

const DAY = '2030-03-12';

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

const DRAFT = { ...FULL, id: 12, title: 'Pitch Night', category: 'business', status: 'draft', registrationOpen: false, rounds: [round(41, 1, 'Main', '09:00', '12:00', HALL)] };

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

describe('create event (FR-EV-01..04)', () => {
  const schedule = {
    date: DAY,
    timeZone: 'Asia/Karachi',
    venues: [
      {
        venue: LAB,
        rounds: [{ roundId: 90, roundName: 'Main', eventId: 50, eventTitle: 'Robotics Expo', status: 'published', organizerId: 9, startsAt: at(DAY, '10:00'), endsAt: at(DAY, '13:00') }],
      },
      { venue: HALL, rounds: [] },
    ],
  };

  async function fillBasics() {
    await userEvent.type(await screen.findByLabelText('Title'), 'Code Sprint');
    await userEvent.selectOptions(screen.getByLabelText('Venue'), '2');
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: DAY } });
  }

  test('the venue check shows a clash and blocks saving until it is fixed', async () => {
    const calls = loggedInAs(ORGANIZER, {
      'GET /venues': () => [200, { venues: [HALL, LAB] }],
      'GET /venues/schedule': () => [200, schedule],
      'POST /events': (body) => [201, { event: { ...DRAFT, id: 13, title: body.title } }],
      'GET /events/13': () => [200, { event: { ...DRAFT, id: 13, title: 'Code Sprint' } }],
    });
    renderAt('/organizer/events/new');
    await fillBasics();

    expect(await screen.findByText(/Lab 01 is booked 10:00–13:00 by Robotics Expo/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save as draft' })).toBeDisabled();
    expect(screen.getByText('Needs 60 of 60 seats (20 teams × 3).')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '13:00' } });
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '16:00' } });
    expect(await screen.findByText('Venue is free')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    expect(await screen.findByText('Event saved as a draft.')).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST');
    expect(post.body).toMatchObject({
      title: 'Code Sprint', venueId: 2, type: 'team', minTeamSize: 2, maxTeamSize: 3, maxEntries: 20,
      startsAt: at(DAY, '13:00'), endsAt: at(DAY, '16:00'),
    });
  });

  test('too many seats for the venue blocks saving', async () => {
    loggedInAs(ORGANIZER, { 'GET /venues': () => [200, { venues: [HALL, LAB] }], 'GET /venues/schedule': () => [200, { ...schedule, venues: [{ venue: LAB, rounds: [] }] }] });
    renderAt('/organizer/events/new');
    await fillBasics();
    const largest = screen.getByLabelText('Largest team');
    await userEvent.clear(largest);
    await userEvent.type(largest, '4');
    expect(await screen.findByText('Lab 01 seats 60, but this event needs 80 (20 teams × 4).')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save as draft' })).toBeDisabled();
  });

  test('a field error from the server shows under its field', async () => {
    loggedInAs(ORGANIZER, {
      'GET /venues': () => [200, { venues: [HALL, LAB] }],
      'GET /venues/schedule': () => [200, { ...schedule, venues: [{ venue: LAB, rounds: [] }] }],
      'POST /events': () => [400, { error: { code: 'VALIDATION_ERROR', message: 'Check the form.', details: { fields: { startsAt: 'must be in the future' } } } }],
    });
    renderAt('/organizer/events/new');
    await fillBasics();
    await userEvent.click(await screen.findByRole('button', { name: 'Save as draft' }));
    expect(await screen.findByText('must be in the future')).toBeInTheDocument();
    expect(screen.getByLabelText('Start date')).toHaveAttribute('aria-invalid', 'true');
  });
});

