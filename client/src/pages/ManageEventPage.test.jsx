// Module 2 screens against a fake API, beside the file they test.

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

  // Bug: payment details typed into the open edit form were ignored by Publish,
  // which checks the saved event, so it failed with "Add payment details".
  test('publish is blocked while the edit form has unsaved changes', async () => {
    const calls = loggedInAs(ORGANIZER, {
      'GET /events/12': () => [200, { event: DRAFT }],
      'GET /venues': () => [200, { venues: [HALL, LAB] }],
    });
    renderAt('/organizer/events/12');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit details' }));

    const publish = screen.getByRole('button', { name: 'Publish' });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAccessibleDescription(/Save or cancel your edits below before you publish this event/);

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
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

