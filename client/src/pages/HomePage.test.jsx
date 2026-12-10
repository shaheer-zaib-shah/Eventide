// Role dashboards (Module 10) against a fake API: what each role sees on its home page.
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
  sponsor: { id: 11, fullName: 'Techlogix Team', role: 'sponsor' },
  admin: { id: 1, fullName: 'System Administrator', role: 'admin' },
};

const NO_NOTES = { unread: 0, latest: [] };
const dash = (role, widgets) => () => [200, { dashboard: { title: `${role} dashboard`, role, widgets } }];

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
  test('participant: counts, upcoming rounds, scores, notifications, open events and chats', async () => {
    const hack = event(1, 'NASCON Hackathon');
    const quiz = event(3, 'Tech Quiz', { category: 'general' });
    loggedInAs(USERS.participant, {
      'GET /dashboard': dash('participant', {
        participantSummary: { confirmed: 2, pendingPayment: 1, paymentsUnderReview: 0, nextHoldEndsAt: soon(1), stay: { id: 5, status: 'allocated', roomType: 'double', checkIn: '2026-12-19', checkOut: '2026-12-22', roomName: 'A-201' }, unreadChat: { messages: 3, chats: 1 } },
        upcomingRounds: [
          { registrationId: 31, status: 'confirmed', event: { id: 1, title: 'NASCON Hackathon', category: 'tech' }, teamName: 'Null Pointers', round: { id: 7, name: 'Round 1', venue: 'Auditorium A', startsAt: soon(3), endsAt: soon(3, 12) } },
          { registrationId: 32, status: 'pending_payment', paymentUnderReview: true, event: { id: 2, title: 'Speed Programming', category: 'tech' }, teamName: null, round: { id: 8, name: 'Prelims', venue: 'Lab 01', startsAt: soon(4), endsAt: soon(4, 12) } },
        ],
        myResults: [{ event: { id: 9, title: 'Old Quiz' }, round: { id: 4, name: 'Final' }, score: 8.4, rank: 2, ranked: 12 }],
        notifications: { unread: 1, latest: [{ id: 1, kind: 'payment_verified', title: 'Payment verified', body: '', link: '/payments', createdAt: soon(-1), read: false }] },
      }),
      'GET /events': () => [200, { events: [hack, quiz], page: 1, pageSize: 6, total: 2 }],
      'GET /chats': () => [200, { chats: [{ eventId: 1, title: 'NASCON Hackathon', status: 'published', unread: 3 }] }],
    });
    renderAt('/participant');

    expect(await screen.findByRole('heading', { name: 'Welcome, Hamza' })).toBeInTheDocument();
    expect((await screen.findByText('Confirmed places')).closest('.stat')).toHaveTextContent('2');
    expect(screen.getByText('Room').closest('.stat')).toHaveTextContent('A-201');
    expect(screen.getByText('Unread chat').closest('.stat')).toHaveTextContent('in 1 event chat');

    const upcoming = screen.getByRole('heading', { name: 'Your upcoming rounds' }).closest('section');
    expect(within(upcoming).getByRole('link', { name: 'NASCON Hackathon' })).toHaveAttribute('href', '/events/1');
    expect(within(upcoming).getByRole('link', { name: 'Speed Programming' })).toHaveAttribute('href', '/payments/registrations/32');
    expect(within(upcoming).getByText('Auditorium A')).toBeInTheDocument();
    expect(within(upcoming).getByText('Payment sent')).toBeInTheDocument(); // paid, waiting for the organizer

    expect(within(screen.getByRole('figure', { name: 'Your scores' })).getByText('8.4 · 2 of 12')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Payment verified' })).toHaveAttribute('href', '/payments');

    // Only events the participant has not joined are suggested.
    const open = (await screen.findByRole('heading', { name: 'Open for registration' })).closest('section');
    expect(within(open).getByRole('article', { name: 'Tech Quiz' })).toBeInTheDocument();
    expect(within(open).queryByRole('article', { name: 'NASCON Hackathon' })).not.toBeInTheDocument();

    const chats = await screen.findByRole('complementary', { name: 'Event chats' });
    expect(await within(chats).findByLabelText('3 unread')).toBeInTheDocument();
  });

  test('organizer: figures, what needs attention, events to manage and seats filled', async () => {
    loggedInAs(USERS.organizer, {
      'GET /dashboard': dash('organizer', {
        organizerSummary: { events: 4, ongoing: 1, open: 2, drafts: 1, confirmedEntries: 42, paymentsToVerify: 3, oldestPendingAt: soon(-1), incomeVerified: 84000, incomePending: 12000, roundsWithoutJudge: 1, guestsArrivingToday: 0 },
        organizerEvents: [
          { id: 1, title: 'NASCON Hackathon', category: 'tech', status: 'published', startsAt: soon(3), endsAt: soon(3, 18), maxEntries: 20, entriesTaken: 8, entriesLeft: 12, confirmed: 6 },
          { id: 2, title: 'Robo Wars', category: 'tech', status: 'draft', startsAt: soon(9), endsAt: soon(9, 18), maxEntries: 10, entriesTaken: 0, entriesLeft: 10, confirmed: 0 },
        ],
        notifications: NO_NOTES,
      }),
      'GET /chats': () => [200, { chats: [] }],
    });
    renderAt('/organizer');

    expect(await screen.findByRole('heading', { name: 'Welcome, Sara' })).toBeInTheDocument();
    expect((await screen.findByText('Confirmed entries')).closest('.stat')).toHaveTextContent('42');
    expect(screen.getByText('Income verified').closest('.stat')).toHaveTextContent('12,000 pending');
    expect(screen.getByRole('link', { name: '3 payments to verify' })).toHaveAttribute('href', '/organizer/payments');
    expect(screen.getByRole('link', { name: '1 round with no judge yet' })).toHaveAttribute('href', '/organizer/judges');
    expect(screen.queryByText(/hostel guest/)).not.toBeInTheDocument(); // nothing due is not listed
    expect(screen.getByRole('link', { name: 'Manage Robo Wars' })).toHaveAttribute('href', '/organizer/events/2');
    const seats = screen.getByRole('figure', { name: 'Seats filled per event' });
    expect(within(seats).getByText('6 of 20')).toBeInTheDocument();
    expect(within(seats).queryByText('Robo Wars')).not.toBeInTheDocument(); // drafts have no entries to chart
  });

  test('judge: rounds still to score and progress per round', async () => {
    loggedInAs(USERS.judge, {
      'GET /dashboard': dash('judge', {
        judgeRounds: [
          { event: { id: 1, title: 'NASCON Hackathon', category: 'tech' }, round: { id: 5, name: 'Final', venue: 'Main Hall', startsAt: soon(2), endsAt: soon(2, 12), resultsPublished: false }, entries: 8, scored: 5 },
          { event: { id: 2, title: 'Tech Quiz', category: 'general' }, round: { id: 6, name: 'Round 1', venue: 'Lab 01', startsAt: soon(-2), endsAt: soon(-2, 12), resultsPublished: true }, entries: 4, scored: 4 },
        ],
        notifications: NO_NOTES,
      }),
      // no GET /chats handler: the chat list fails with 404
    });
    renderAt('/judge');

    expect(await screen.findByRole('heading', { name: 'Welcome, Ayesha' })).toBeInTheDocument();
    expect((await screen.findByText('Entries to score')).closest('.stat')).toHaveTextContent('3'); // 8 - 5; the published round is done
    expect(screen.getByText('Score sheets done').closest('.stat')).toHaveTextContent('9');
    expect(screen.getByRole('link', { name: 'Score NASCON Hackathon, Final' })).toHaveTextContent('5 of 8 scored');
    expect(screen.queryByRole('link', { name: /Score Tech Quiz/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('figure', { name: 'Scoring progress' })).getByText('4 of 4')).toBeInTheDocument();
    expect(await screen.findByText('Chats could not be loaded.')).toBeInTheDocument();
  });

  test('sponsor: sponsorships with a link to pay, and deliverables done', async () => {
    loggedInAs(USERS.sponsor, {
      'GET /dashboard': dash('sponsor', {
        sponsorships: [
          { id: 3, status: 'active', price: 250000, activatedAt: soon(-5), event: { id: 1, title: 'NASCON Hackathon', category: 'tech' }, packageName: 'Gold', deliverables: 5, delivered: 3 },
          { id: 4, status: 'pending_payment', price: 150000, activatedAt: null, event: { id: 2, title: 'AI/ML Challenge', category: 'tech' }, packageName: 'Silver', deliverables: 0, delivered: 0 },
        ],
        notifications: NO_NOTES,
      }),
      'GET /events': () => [200, { events: [], page: 1, pageSize: 6, total: 0 }],
    });
    renderAt('/sponsor');

    expect((await screen.findByText('Deliverables done', { selector: 'dt' })).closest('.stat')).toHaveTextContent('3 of 5');
    expect(screen.getByRole('link', { name: 'Silver sponsorship of AI/ML Challenge' })).toHaveAttribute('href', '/payments/sponsorships/4');
    expect(within(screen.getByRole('figure', { name: 'Deliverables done' })).getByText('3 of 5')).toBeInTheDocument();
    expect(screen.getByText('Nothing new. Updates about your events appear here.')).toBeInTheDocument();
  });

  test('admin: Eventide-wide figures, accounts by role, and nothing due says so', async () => {
    loggedInAs(USERS.admin, {
      'GET /dashboard': dash('admin', {
        adminSummary: {
          accounts: 10,
          accountsByRole: [{ role: 'participant', count: 6 }, { role: 'organizer', count: 1 }, { role: 'judge', count: 1 }, { role: 'sponsor', count: 1 }, { role: 'admin', count: 1 }],
          eventsLive: 5, eventsOngoing: 1, paymentsPending: 0, stayPaymentsToVerify: 0, refundsPending: 0, waitlisted: 0, hostelTonight: { guests: 18, places: 40 },
        },
        liveEvents: [{ id: 3, title: 'Tech Quiz', category: 'general', status: 'ongoing', startsAt: soon(0), endsAt: soon(0, 18), maxEntries: 30, entriesTaken: 24, entriesLeft: 6, confirmed: 24, organizer: 'Sara Malik' }],
        notifications: NO_NOTES,
      }),
      'GET /chats': () => [200, { chats: [] }],
    });
    renderAt('/admin');

    expect((await screen.findByText('Hostel tonight')).closest('.stat')).toHaveTextContent('18 of 40');
    expect(screen.getByText('Nothing needs you right now.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tech Quiz' })).toHaveTextContent('Sara Malik');
    expect(within(screen.getByRole('figure', { name: 'Accounts by role' })).getByText('Participants')).toBeInTheDocument();
  });

  test('a dashboard that cannot load says why and keeps the rest of the page', async () => {
    loggedInAs(USERS.organizer, {
      'GET /dashboard': () => [500, { error: { code: 'INTERNAL', message: 'Something went wrong on our side.' } }],
      'GET /chats': () => [200, { chats: [] }],
    });
    renderAt('/organizer');
    expect(await screen.findByText('Something went wrong on our side.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Welcome, Sara' })).toBeInTheDocument();
  });
});
