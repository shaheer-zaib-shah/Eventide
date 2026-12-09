// Participant: request a stay and follow it (FR-ACC-01..03).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loggedInAs, renderAt, USERS } from '../test/appHarness';
import { PRICES, stay, WINDOW } from '../test/stayFixtures';

afterEach(() => vi.unstubAllGlobals());

const overview = (request = null, window = WINDOW) => () => [200, { window, prices: PRICES, freeTonight: { single: 1, double: 3, dormitory: 9 }, request }];

describe('accommodation page', () => {
  test('without a confirmed registration it points to the events', async () => {
    loggedInAs(USERS.participant, { 'GET /accommodation': overview(null, { earliestCheckIn: null, latestCheckOut: null, events: [] }) });
    renderAt('/participant/accommodation');
    expect(await screen.findByText('You need a confirmed registration in an event before asking for a room.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Request a room' })).not.toBeInTheDocument();
  });

  test('shows the allowed dates, works out the charge and sends the request', async () => {
    const calls = loggedInAs(USERS.participant, {
      'GET /accommodation': overview(),
      'POST /accommodation/requests': (body) => [201, { request: stay({ ...body, nights: 3 }) }],
    });
    renderAt('/participant/accommodation');
    expect(await screen.findByText(/You are confirmed in Hackathon Sprint, Speed Programming/)).toBeInTheDocument();
    expect(screen.getByLabelText('Check-in')).toHaveValue('2026-12-19');
    expect(screen.getByLabelText('Check-out (by 12:00 noon)')).toHaveValue('2026-12-22');
    expect(screen.getByText('PKR 3,600')).toBeInTheDocument(); // 3 nights × 1,200

    await userEvent.click(screen.getByRole('radio', { name: /^Single/ }));
    expect(screen.getByText('PKR 6,000')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Request a room' }));
    expect(calls.find((c) => c.method === 'POST').body).toEqual({ roomType: 'single', checkIn: '2026-12-19', checkOut: '2026-12-22' });
    expect(await screen.findByRole('link', { name: 'Pay PKR 3,600' })).toHaveAttribute('href', '/payments/accommodation/30');
  });

  test('a date outside the window shows the server\'s reason under the field', async () => {
    loggedInAs(USERS.participant, {
      'GET /accommodation': overview(),
      'POST /accommodation/requests': () => [422, { error: { code: 'RULE_VIOLATION', message: 'checkIn: you can check in from 2026-12-19', details: { field: 'checkIn' } } }],
    });
    renderAt('/participant/accommodation');
    await userEvent.click(await screen.findByRole('button', { name: 'Request a room' }));
    expect(await screen.findByText('checkIn: you can check in from 2026-12-19')).toBeInTheDocument();
  });

  test('a stay with a room shows it; a wait-listed one can be withdrawn', async () => {
    loggedInAs(USERS.participant, { 'GET /accommodation': overview(stay({ status: 'allocated', allocation: { id: 8, room: { id: 2, name: 'A-201' } } })) });
    renderAt('/participant/accommodation');
    expect(await screen.findByText('Room given')).toBeInTheDocument();
    expect(screen.getByText('A-201')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw request' })).not.toBeInTheDocument();
  });

  test('withdrawing a wait-listed stay warns about the refund', async () => {
    const calls = loggedInAs(USERS.participant, {
      'GET /accommodation': overview(stay({ status: 'waitlisted' })),
      'POST /accommodation/requests/30/cancel': () => [200, { request: stay({ status: 'cancelled' }) }],
    });
    renderAt('/participant/accommodation');
    await userEvent.click(await screen.findByRole('button', { name: 'Withdraw request' }));
    expect(screen.getByText('Your payment will be refunded.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, withdraw' }));
    expect(calls.some((c) => c.path === '/accommodation/requests/30/cancel')).toBe(true);
    expect(await screen.findByText('Withdrawn')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request a room' })).toBeInTheDocument();
  });
});
