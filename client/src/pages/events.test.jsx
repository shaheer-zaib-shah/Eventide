// Module 2 screens against a fake API (the real API is covered by the server tests).
import { describe, expect, test, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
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

describe('browse events (FR-EV-07)', () => {
  test('a visitor sees published events in the public frame', async () => {
    mockApi({ ...base, 'GET /events': () => [200, { events: [SUMMARY], page: 1, pageSize: 12, total: 1 }] });
    renderAt('/events');
    const card = await screen.findByRole('article', { name: 'Code Sprint' });
    expect(within(card).getByText('PKR 1,500')).toBeInTheDocument();
    expect(within(card).getByText('Teams of 2–3')).toBeInTheDocument();
    expect(within(card).getByText('Lab 01 + 1 more venue')).toBeInTheDocument();
    expect(within(card).getByText('20 of 20 teams left')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign up' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  });

  test('a category chip filters on the server and resets to page 1', async () => {
    const calls = mockApi({
      ...base,
      'GET /events': (_, path) => [200, { events: path.includes('category=gaming') ? [] : [SUMMARY], page: 1, pageSize: 12, total: path.includes('category=gaming') ? 0 : 1 }],
    });
    renderAt('/events');
    await screen.findByRole('article', { name: 'Code Sprint' });
    await userEvent.click(screen.getByRole('button', { name: 'Gaming' }));
    expect(await screen.findByText(/No events match/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gaming' })).toHaveAttribute('aria-pressed', 'true');
    expect(calls.at(-1).path).toBe('/events?category=gaming&page=1&pageSize=12');
  });
});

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

describe('my events', () => {
  test('status tabs filter the list', async () => {
    loggedInAs(ORGANIZER, { 'GET /events/mine': () => [200, { events: [SUMMARY, DRAFT] }] });
    renderAt('/organizer/events');
    expect(await screen.findByRole('link', { name: 'Manage Code Sprint' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Drafts' }));
    expect(screen.queryByRole('link', { name: 'Manage Code Sprint' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage Pitch Night' })).toBeInTheDocument();
  });

  test('a participant is sent home', async () => {
    loggedInAs(PARTICIPANT);
    renderAt('/organizer/events');
    expect(await screen.findByRole('link', { name: 'Browse events' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'My events' })).not.toBeInTheDocument();
  });
});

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

describe('manage event (FR-EV-05, FR-EV-10)', () => {
  test('criteria weights total live and save only at 100', async () => {
    const calls = loggedInAs(ORGANIZER, {
      'GET /events/12': () => [200, { event: DRAFT }],
      'GET /venues': () => [200, { venues: [HALL, LAB] }],
      'PUT /events/12/rounds/41/criteria': (body) => [200, { event: { ...DRAFT, rounds: [{ ...DRAFT.rounds[0], criteria: body.criteria.map((c, i) => ({ id: i + 1, ...c })) }] } }],
    });
    renderAt('/organizer/events/12');
    await userEvent.type(await screen.findByLabelText('Criterion 1'), 'Idea');
    const w1 = screen.getByLabelText('Weight %');
    await userEvent.clear(w1);
    await userEvent.type(w1, '60');
    expect(screen.getByText('Weights total 60 of 100')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save criteria' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Add criterion' }));
    await userEvent.type(screen.getByLabelText('Criterion 2'), 'Delivery');
    await userEvent.type(screen.getAllByLabelText('Weight %')[1], '40');
    expect(screen.getByText('Weights total 100 of 100')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save criteria' }));
    expect(await screen.findByText('Criteria for "Main" saved.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT').body.criteria).toEqual([
      { name: 'Idea', maxMarks: 10, weight: 60 },
      { name: 'Delivery', maxMarks: 10, weight: 40 },
    ]);
  });

  test('publish moves the status on; cancel asks first', async () => {
    const calls = loggedInAs(ORGANIZER, {
      'GET /events/12': () => [200, { event: DRAFT }],
      'GET /venues': () => [200, { venues: [HALL, LAB] }],
      'PATCH /events/12/status': (body) => [200, { event: { ...DRAFT, status: body.status } }],
    });
    renderAt('/organizer/events/12');
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Event is now published.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as ongoing' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel event' }));
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel it' }));
    expect(await screen.findByText('Event cancelled.')).toBeInTheDocument();
    expect(calls.at(-1).body).toEqual({ status: 'cancelled' });
    expect(screen.queryByRole('button', { name: 'Cancel event' })).not.toBeInTheDocument();
  });

  test('a round that clashes shows the server message', async () => {
    loggedInAs(ORGANIZER, {
      'GET /events/12': () => [200, { event: DRAFT }],
      'GET /venues': () => [200, { venues: [HALL, LAB] }],
      'POST /events/12/rounds': () => [409, { error: { code: 'CONFLICT', message: 'Lab 01 is booked 10:00–13:00 on 12 Mar 2030 by Robotics Expo.' } }],
    });
    renderAt('/organizer/events/12');
    const form = await screen.findByRole('form', { name: 'Add a round' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Final');
    await userEvent.selectOptions(within(form).getByLabelText('Venue'), '2');
    fireEvent.change(within(form).getByLabelText('Starts'), { target: { value: '10:00' } });
    fireEvent.change(within(form).getByLabelText('Ends'), { target: { value: '11:00' } });
    await userEvent.click(within(form).getByRole('button', { name: 'Add round' }));
    expect(await within(form).findByText(/Lab 01 is booked 10:00–13:00/)).toBeInTheDocument();
  });
});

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
