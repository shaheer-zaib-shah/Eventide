// Organizer: guests of own events, check-in and check-out (FR-ACC-05).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loggedInAs, renderAt, USERS } from '../test/appHarness';
import { stay } from '../test/stayFixtures';

afterEach(() => vi.unstubAllGlobals());

const allocated = stay({ status: 'allocated', allocation: { id: 8, room: { id: 2, name: 'A-201' } } });

describe('guests page', () => {
  test('lists paid guests with their events; unpaid requests are left out', async () => {
    loggedInAs(USERS.organizer, { 'GET /accommodation/requests': () => [200, { requests: [allocated, stay({ id: 31, participant: { id: 5, name: 'Hina Malik', gender: 'female' } })] }] });
    renderAt('/organizer/accommodation');
    expect(await screen.findByText('Ali Raza')).toBeInTheDocument();
    expect(screen.getByText('Hackathon Sprint')).toBeInTheDocument();
    expect(screen.queryByText('Hina Malik')).not.toBeInTheDocument();
  });

  test('check-in then check-out', async () => {
    let current = allocated;
    const calls = loggedInAs(USERS.organizer, {
      'GET /accommodation/requests': () => [200, { requests: [current] }],
      'POST /accommodation/requests/30/check-in': () => [200, { request: (current = { ...allocated, status: 'checked_in' }) }],
      'POST /accommodation/requests/30/check-out': () => [200, { request: (current = { ...allocated, status: 'checked_out' }) }],
    });
    renderAt('/organizer/accommodation');
    await userEvent.click(await screen.findByRole('button', { name: 'Check in Ali Raza' }));
    expect(await screen.findByText('Ali Raza checked in to A-201.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check out Ali Raza' }));
    expect(await screen.findByText('Ali Raza checked out; the place is free again.')).toBeInTheDocument();
    expect(screen.getByText('Checked out')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.path)).toEqual(['/accommodation/requests/30/check-in', '/accommodation/requests/30/check-out']);
  });

  test('no guests yet says so', async () => {
    loggedInAs(USERS.organizer, { 'GET /accommodation/requests': () => [200, { requests: [] }] });
    renderAt('/organizer/accommodation');
    expect(await screen.findByText('None of your participants has a paid hostel stay yet.')).toBeInTheDocument();
  });
});
