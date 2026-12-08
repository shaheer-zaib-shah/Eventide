// Module 3 screens against a fake API (the real API is covered by the server tests).
import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { tokenStore } from '../api/tokenStore';

const at = (date, time) => new Date(`${date}T${time}`).toISOString();
const DAY = '2030-03-12';
const HOLD = new Date(Date.now() + 47 * 3600 * 1000 + 30 * 60 * 1000).toISOString();

const ALI = { id: 4, fullName: 'Ali Raza', email: 'ali@bahria.edu.pk', role: 'participant', isActive: true, createdAt: '2026-12-05T10:00:00Z' };
const SANA = { id: 7, fullName: 'Sana Malik', email: 'sana@eventide.pk', role: 'organizer', isActive: true, createdAt: '2026-12-01T10:00:00Z' };
const MENUS = {
  participant: [
    { label: 'Dashboard', path: '/participant' },
    { label: 'Browse events', path: '/events' },
    { label: 'My registrations', path: '/participant/registrations' },
  ],
  organizer: [
    { label: 'Dashboard', path: '/organizer' },
    { label: 'My events', path: '/organizer/events' },
    { label: 'Registrations', path: '/organizer/registrations' },
  ],
};

const base = {
  organizer: { id: 7, name: 'Sana Malik' }, category: 'tech', fee: 2000, prizePool: 0, status: 'published', registrationOpen: true,
  startsAt: at(DAY, '09:00'), endsAt: at(DAY, '18:00'), description: '', rules: '', rounds: [], venue: null,
};
const TEAM_EVENT = { ...base, id: 21, title: 'Hackathon Sprint', type: 'team', minTeamSize: 3, maxTeamSize: 5, maxEntries: 20, entriesLeft: 7 };
const SOLO_EVENT = { ...base, id: 22, title: 'Startup Pitch', type: 'individual', minTeamSize: null, maxTeamSize: null, maxEntries: 40, entriesLeft: 12, fee: 800 };

const member = (id, fullName, email, isLeader = false, university = 'Bahria University') => ({ id, fullName, email, university, isLeader });
const summary = (e) => ({ id: e.id, title: e.title, type: e.type, status: e.status, fee: e.fee, startsAt: e.startsAt, endsAt: e.endsAt });
const teamReg = (overrides = {}) => ({
  id: 301, kind: 'team', status: 'pending_payment', seatCount: 3, holdExpiresAt: HOLD, createdAt: '2026-12-09T09:00:00Z', cancelledAt: null,
  event: summary(TEAM_EVENT), team: { id: 9, name: 'Byte Me', leaderId: 4 },
  members: [member(4, 'Ali Raza', 'ali@bahria.edu.pk', true), member(5, 'Sara Khan', 'sara@bahria.edu.pk'), member(6, 'Omar Farooq', 'omar@nust.edu.pk', false, 'NUST')],
  ...overrides,
});
const soloReg = (overrides = {}) => ({
  id: 302, kind: 'individual', status: 'pending_payment', seatCount: 1, holdExpiresAt: HOLD, createdAt: '2026-12-09T09:30:00Z', cancelledAt: null,
  event: summary(SOLO_EVENT), members: [member(4, 'Ali Raza', 'ali@bahria.edu.pk', true)], ...overrides,
});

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
      const [status, json, headers] = handler ? handler(body, path) : [404, { error: { code: 'NOT_FOUND', message: 'No route' } }];
      const text = typeof json === 'string' ? json : json === null ? null : JSON.stringify(json);
      return new Response(text, { status, headers });
    })
  );
  return calls;
}

function loggedInAs(user, extra = {}) {
  tokenStore.set('token-1');
  return mockApi({
    'GET /settings': () => [200, { settings: { seatHoldHours: 48 } }],
    'GET /users/me': () => [200, { user, dashboard: { title: 'x', menu: MENUS[user.role] } }],
    ...extra,
  });
}

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );

afterEach(() => vi.unstubAllGlobals());

describe('register on the event page (FR-REG-01, FR-REG-02)', () => {
  test('individual: one click holds a place and shows the hold end', async () => {
    const calls = loggedInAs(ALI, {
      'GET /events/22': () => [200, { event: SOLO_EVENT }],
      'GET /registrations/mine': () => [200, { registrations: [] }],
      'POST /events/22/registrations': () => [201, { registration: soloReg(), warning: null }],
    });
    renderAt('/events/22');
    await userEvent.click(await screen.findByRole('button', { name: 'Register and hold place' }));
    expect(await screen.findByRole('heading', { name: 'You are registered' })).toBeInTheDocument();
    expect(screen.getByText(/Pending payment\./).parentElement).toHaveTextContent(/47 h \d+ min left/);
    expect(calls.find((c) => c.method === 'POST').body).toEqual({});
    expect(calls.filter((c) => c.path === '/events/22')).toHaveLength(2); // places left reloaded
  });

  test('team: live size check, then the body with name and member e-mails', async () => {
    const calls = loggedInAs(ALI, {
      'GET /events/21': () => [200, { event: TEAM_EVENT }],
      'GET /registrations/mine': () => [200, { registrations: [] }],
      'POST /events/21/registrations': () => [201, { registration: teamReg(), warning: 'Registered, but the rounds overlap other events: Sara Khan has Robotics Expo at 10:00–13:00 on 12 Mar 2030.' }],
    });
    renderAt('/events/21');
    await userEvent.type(await screen.findByLabelText('Team name'), 'Byte Me');
    const submit = screen.getByRole('button', { name: 'Register team and hold place' });
    expect(screen.getByText('Team of 1, including you')).toBeInTheDocument();
    expect(submit).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Member 1 e-mail'), 'sara@bahria.edu.pk');
    await userEvent.type(screen.getByLabelText('Member 2 e-mail'), 'omar@nust.edu.pk');
    expect(screen.getByText('Within 3–5')).toBeInTheDocument();
    await userEvent.click(submit);

    expect(await screen.findByRole('heading', { name: 'Byte Me is registered' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Sara Khan has Robotics Expo');
    expect(calls.find((c) => c.method === 'POST').body).toEqual({ teamName: 'Byte Me', memberEmails: ['sara@bahria.edu.pk', 'omar@nust.edu.pk'] });
  });

  test('server errors land under the member and the team name they are about', async () => {
    let reply = [400, { error: { code: 'VALIDATION_FAILED', message: 'memberEmails: no participant account uses nobody@gmail.com. Ask them to sign up first.', details: { field: 'memberEmails', email: 'nobody@gmail.com' } } }];
    loggedInAs(ALI, {
      'GET /events/21': () => [200, { event: TEAM_EVENT }],
      'GET /registrations/mine': () => [200, { registrations: [] }],
      'POST /events/21/registrations': () => reply,
    });
    renderAt('/events/21');
    await userEvent.type(await screen.findByLabelText('Team name'), 'Byte Me');
    await userEvent.type(screen.getByLabelText('Member 1 e-mail'), 'sara@bahria.edu.pk');
    await userEvent.type(screen.getByLabelText('Member 2 e-mail'), 'nobody@gmail.com');
    await userEvent.click(screen.getByRole('button', { name: 'Register team and hold place' }));
    expect(await screen.findByText('No participant account uses nobody@gmail.com. Ask them to sign up first.')).toBeInTheDocument();
    expect(screen.getByLabelText('Member 2 e-mail')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Member 1 e-mail')).not.toHaveAttribute('aria-invalid');

    reply = [409, { error: { code: 'CONFLICT', message: 'A team named "Byte Me" is already registered for this event. Choose another name.', details: { field: 'teamName' } } }];
    await userEvent.click(screen.getByRole('button', { name: 'Register team and hold place' }));
    expect(await screen.findByText(/A team named "Byte Me" is already registered/)).toBeInTheDocument();
    expect(screen.getByLabelText('Team name')).toHaveAttribute('aria-invalid', 'true');
  });

  test('already registered: the box shows the registration, not the form', async () => {
    loggedInAs(ALI, {
      'GET /events/21': () => [200, { event: TEAM_EVENT }],
      'GET /registrations/mine': () => [200, { registrations: [teamReg()] }],
    });
    renderAt('/events/21');
    expect(await screen.findByRole('heading', { name: 'You are registered' })).toBeInTheDocument();
    expect(screen.getByText('Ali Raza (leader), Sara Khan, Omar Farooq')).toBeInTheDocument();
    expect(screen.queryByLabelText('Team name')).not.toBeInTheDocument();
  });
});

describe('my registrations (FR-REG-07, FR-REG-08)', () => {
  test('the leader cancels after confirming; a member is told only the leader can', async () => {
    const memberOf = teamReg({ id: 303, team: { id: 10, name: 'Semicolons', leaderId: 8 }, status: 'confirmed', holdExpiresAt: null, members: [member(8, 'Hira Shah', 'hira@fast.edu.pk', true), member(4, 'Ali Raza', 'ali@bahria.edu.pk')] });
    const calls = loggedInAs(ALI, {
      'GET /registrations/mine': () => [200, { registrations: [soloReg(), memberOf, soloReg({ id: 304, status: 'expired', event: { ...summary(SOLO_EVENT), title: 'Quiz Bowl' } })] }],
      'DELETE /registrations/302': () => [200, { registration: soloReg({ status: 'cancelled', holdExpiresAt: null }), refundDue: false }],
    });
    renderAt('/participant/registrations');

    const pitch = await screen.findByRole('article', { name: 'Startup Pitch' });
    expect(within(pitch).getByText(/left to pay PKR 800/)).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'Hackathon Sprint' })).getByText('Only the team leader can cancel.')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Quiz Bowl' })).not.toBeInTheDocument(); // past, other tab

    await userEvent.click(within(pitch).getByRole('button', { name: 'Cancel registration for Startup Pitch' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await userEvent.click(within(pitch).getByRole('button', { name: 'Yes, cancel' }));
    expect(await screen.findByText('Registration for Startup Pitch cancelled. Its place is free again.')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Startup Pitch' })).not.toBeInTheDocument(); // moved to past

    await userEvent.click(screen.getByRole('button', { name: 'Past and cancelled' }));
    expect(screen.getByRole('article', { name: 'Quiz Bowl' })).toHaveTextContent('Expired');
    expect(screen.getByRole('article', { name: 'Startup Pitch' })).toHaveTextContent('Cancelled');
  });
});

describe('organizer registrations (FR-REG-08)', () => {
  const organizerApi = (extra = {}) =>
    loggedInAs(SANA, {
      'GET /events/mine': () => [200, { events: [{ ...TEAM_EVENT, status: 'draft', id: 20, title: 'Draft Thing' }, TEAM_EVENT, SOLO_EVENT] }],
      'GET /events/21/registrations': () => [
        200,
        {
          event: TEAM_EVENT,
          registrations: [
            teamReg(),
            teamReg({ id: 305, status: 'confirmed', holdExpiresAt: null, seatCount: 4, team: { id: 11, name: 'Null Pointers', leaderId: 12 }, members: [member(12, 'Hira Shah', 'h@f.pk', true, 'FAST')] }),
            teamReg({ id: 306, status: 'expired', holdExpiresAt: null, team: { id: 12, name: 'Lambda Lads', leaderId: 13 }, members: [member(13, 'Saad Ahmed', 's@n.pk', true, 'NUST')] }),
          ],
        },
      ],
      'GET /events/22/registrations': () => [200, { event: SOLO_EVENT, registrations: [soloReg()] }],
      ...extra,
    });

  test('first published event, counts, status filter and another event', async () => {
    organizerApi();
    renderAt('/organizer/registrations');
    expect(await screen.findByRole('cell', { name: /Byte Me/ })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Event' })).toHaveValue('21'); // the draft is not offered
    expect(screen.getByText('Teams in').nextSibling).toHaveTextContent('2 of 20');
    expect(screen.getByText('People').nextSibling).toHaveTextContent('7');

    await userEvent.click(screen.getByRole('button', { name: 'Expired' }));
    expect(screen.getByRole('cell', { name: /Lambda Lads/ })).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: /Byte Me/ })).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Event' }), '22');
    expect(await screen.findByRole('cell', { name: 'ali@bahria.edu.pk' })).toBeInTheDocument();
    expect(screen.getByText('Participants in').nextSibling).toHaveTextContent('1 of 40');
  });

  test('Export CSV downloads the file the server names', async () => {
    const createObjectURL = vi.fn(() => 'blob:csv');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const calls = organizerApi({
      'GET /events/21/registrations/export': () => [200, '"Registration","Status"\r\n', { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="hackathon-sprint-registrations.csv"' }],
    });
    renderAt('/organizer/registrations?event=21');
    await userEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    expect(click.mock.contexts[0].download).toBe('hackathon-sprint-registrations.csv');
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(calls.some((c) => c.path === '/events/21/registrations/export')).toBe(true);
  });
});
