// Module 2 screens against a fake API, beside the file they test.

import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';

// Local wall-clock times, so the tests pass in any time zone.
const at = (date, time) => new Date(`${date}T${time}`).toISOString();

const DAY = '2030-03-12';

const SUMMARY = {
  id: 11, title: 'Code Sprint', category: 'tech', type: 'team', minTeamSize: 2, maxTeamSize: 3, maxEntries: 20, entriesLeft: 20,
  fee: 1500, prizePool: 50000, startsAt: at(DAY, '09:00'), endsAt: at(DAY, '17:00'), status: 'published', registrationOpen: true,
  organizer: { id: 7, name: 'Sara Malik' }, venue: { name: 'Lab 01', others: 1 },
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
    await userEvent.click(screen.getByRole('button', { name: /^Gaming/ }));
    expect(await screen.findByText(/No events match/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Gaming/ })).toHaveAttribute('aria-pressed', 'true');
    expect(calls.at(-1).path).toBe('/events?category=gaming&page=1&pageSize=12');
  });
});

