// Module 3 screens against a fake API, beside the file they test.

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

  test('after paying, the ticket says the payment is being checked instead of offering Pay now again', async () => {
    loggedInAs(ALI, {
      'GET /registrations/mine': () => [200, { registrations: [soloReg({ paymentUnderReview: true }), teamReg({ paymentUnderReview: false })] }],
    });
    renderAt('/participant/registrations');

    const paid = await screen.findByRole('article', { name: 'Startup Pitch' });
    expect(within(paid).getByText('Payment sent')).toBeInTheDocument();
    expect(within(paid).getByText(/The organizer is checking it; your place is kept/)).toBeInTheDocument();
    expect(within(paid).queryByRole('link', { name: 'Pay now for Startup Pitch' })).not.toBeInTheDocument();
    expect(within(paid).queryByText(/left to pay/)).not.toBeInTheDocument();
    expect(within(paid).getByRole('link', { name: 'See the payment for Startup Pitch' })).toHaveAttribute('href', '/payments/registrations/302');

    // Not paid yet: still asks for payment.
    const unpaid = screen.getByRole('article', { name: 'Hackathon Sprint' });
    expect(within(unpaid).getByRole('link', { name: 'Pay now for Hackathon Sprint' })).toBeInTheDocument();
    expect(within(unpaid).getByText(/left to pay/)).toBeInTheDocument();
  });
});
