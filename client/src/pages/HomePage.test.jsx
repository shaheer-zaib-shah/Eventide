// Role dashboards against a fake API: what each role sees on its home page.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { tokenStore } from '../api/tokenStore';

const soon = (days, hour = 10) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

const event = (id, title, extra = {}) => ({
  id, title, category: 'tech', type: 'team', minTeamSize: 2, maxTeamSize: 4, maxEntries: 20, entriesLeft: 8, fee: 1000, prizePool: 50000,
  startsAt: soon(3), endsAt: soon(3, 18), status: 'published', registrationOpen: true, organizer: { id: 7, name: 'Sara Malik' }, venue: { name: 'Lab 01', others: 0 },
  ...extra,
});

const USERS = {
  participant: { id: 4, fullName: 'Hamza Tariq', role: 'participant' },
  organizer: { id: 7, fullName: 'Sara Malik', role: 'organizer' },
  judge: { id: 9, fullName: 'Dr. Ayesha Noor', role: 'judge' },
};

function mockApi(handlers) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      const method = init.method ?? 'GET';
      const path = url.replace(/^\/api/, '');
      const handler = handlers[`${method} ${path.split('?')[0]}`];
      const [status, json] = handler ? handler() : [404, { error: { code: 'NOT_FOUND', message: 'No route' } }];
      return new Response(JSON.stringify(json), { status });
    })
  );
}

function loggedInAs(user, extra = {}) {
  tokenStore.set('token-1');
  mockApi({
    'GET /settings': () => [200, { settings: { seatHoldHours: 48 } }],
    'GET /users/me': () => [200, { user, dashboard: { title: `${user.role} dashboard`, menu: [{ label: 'Dashboard', path: `/${user.role}` }] } }],
    'GET /notifications': () => [200, { unread: 0, notifications: [] }],
    ...extra,
  });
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

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

describe('role dashboards', () => {
  test('participant: counts, upcoming places, open events and event chats', async () => {
    const hack = event(1, 'NASCON Hackathon');
    const speed = event(2, 'Speed Programming');
    const quiz = event(3, 'Tech Quiz', { category: 'general' });
    loggedInAs(USERS.participant, {
      'GET /registrations/mine': () => [
        200,
        {
          registrations: [
            { id: 31, kind: 'team', status: 'confirmed', event: hack, team: { name: 'Null Pointers', leaderId: 4 } },
            { id: 32, kind: 'individual', status: 'pending_payment', holdExpiresAt: soon(1), event: speed },
            { id: 33, kind: 'individual', status: 'cancelled', event: quiz },
          ],
        },
      ],
      'GET /events': () => [200, { events: [hack, speed, quiz], page: 1, pageSize: 6, total: 3 }],
      'GET /chats': () => [200, { chats: [{ eventId: 1, title: 'NASCON Hackathon', status: 'published', unread: 3 }] }],
    });
    renderAt('/participant');

    expect(await screen.findByRole('heading', { name: 'Welcome, Hamza' })).toBeInTheDocument();
    const upcoming = (await screen.findByRole('heading', { name: 'Your upcoming events' })).closest('section');
    expect(within(upcoming).getByRole('link', { name: /NASCON Hackathon/ })).toHaveAttribute('href', '/events/1');
    expect(within(upcoming).queryByRole('link', { name: /Tech Quiz/ })).not.toBeInTheDocument(); // cancelled places are not shown
    expect(within(upcoming).getByRole('link', { name: /Speed Programming/ })).toHaveAttribute('href', '/payments/registrations/32');

    // Only events the participant has not joined are suggested.
    const open = (await screen.findByRole('heading', { name: 'Open for registration' })).closest('section');
    expect(within(open).getByRole('article', { name: 'Tech Quiz' })).toBeInTheDocument();
    expect(within(open).queryByRole('article', { name: 'NASCON Hackathon' })).not.toBeInTheDocument();

    const chats = await screen.findByRole('complementary', { name: 'Event chats' });
    expect(await within(chats).findByLabelText('3 unread')).toBeInTheDocument();
    expect(within(chats).getByRole('link', { name: /NASCON Hackathon/ })).toHaveAttribute('href', '/chat/1');
  });

  test('organizer: events by status with links to manage them', async () => {
    loggedInAs(USERS.organizer, {
      'GET /events/mine': () => [
        200,
        {
          events: [
            event(1, 'NASCON Hackathon'),
            event(2, 'Robo Wars', { status: 'draft' }),
            event(3, 'Valorant Cup', { status: 'ongoing', category: 'gaming' }),
            event(4, 'Old Quiz', { status: 'completed' }),
          ],
        },
      ],
      'GET /chats': () => [200, { chats: [] }],
    });
    renderAt('/organizer');

    expect(await screen.findByRole('heading', { name: 'Welcome, Sara' })).toBeInTheDocument();
    const section = (await screen.findByRole('heading', { name: 'Events to look after' })).closest('section');
    expect(within(section).getByRole('link', { name: 'Manage Robo Wars' })).toHaveAttribute('href', '/organizer/events/2');
    expect(within(section).queryByText('Old Quiz')).not.toBeInTheDocument(); // finished events drop off
    expect(screen.getByText('Open for entries').closest('.stat')).toHaveTextContent('1');
    expect(screen.getByText(/once your place is confirmed/)).toBeInTheDocument();
  });

  test('judge: assigned rounds; a dashboard block that fails to load stays hidden', async () => {
    loggedInAs(USERS.judge, {
      'GET /judging/rounds': () => [200, { rounds: [{ id: 5, name: 'Final', startsAt: soon(2), event: event(1, 'NASCON Hackathon') }] }],
      // no GET /chats handler: the chat list fails with 404
    });
    renderAt('/judge');

    expect(await screen.findByRole('heading', { name: 'Welcome, Ayesha' })).toBeInTheDocument();
    expect(await screen.findByText('Final', { exact: false })).toBeInTheDocument();
    expect(await screen.findByText('Chats could not be loaded.')).toBeInTheDocument();
  });
});
