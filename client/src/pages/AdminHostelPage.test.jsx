// Admin: hostel prices, rooms and stays (FR-ACC-02..05).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loggedInAs, renderAt, USERS } from '../test/appHarness';
import { PRICES, room, stay } from '../test/stayFixtures';

afterEach(() => vi.unstubAllGlobals());

const base = (extra = {}, requests = [stay({ status: 'waitlisted' })]) => ({
  'GET /hostel': () => [200, { hostel: { prices: PRICES, paymentDetails: 'Meezan Bank 0101-99', checkoutTime: '12:00' } }],
  'GET /rooms': () => [200, { night: '2026-12-20', rooms: [room(), room({ id: 3, name: 'B-201', gender: 'female', guestsTonight: 0 })] }],
  'GET /accommodation/requests': () => [200, { requests }],
  ...extra,
});

describe('hostel page', () => {
  test('rooms show their guests tonight', async () => {
    loggedInAs(USERS.admin, base());
    renderAt('/admin/hostel');
    expect(await screen.findByRole('meter', { name: 'A-201 guests tonight' })).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
  });

  test('saving prices sends numbers and the payment details', async () => {
    const calls = loggedInAs(USERS.admin, base({ 'PUT /hostel': (body) => [200, { hostel: { ...body, checkoutTime: '12:00' } }] }));
    renderAt('/admin/hostel');
    const single = await screen.findByLabelText('Single: price a night (PKR)');
    await userEvent.clear(single);
    await userEvent.type(single, '2500');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(calls.find((c) => c.method === 'PUT').body).toEqual({ prices: { single: 2500, double: 1200, dormitory: 600 }, paymentDetails: 'Meezan Bank 0101-99' });
    expect(await screen.findByText(/New prices apply to new requests only/)).toBeInTheDocument();
  });

  test('a wait-listed guest can only be offered rooms of their type and gender', async () => {
    const calls = loggedInAs(
      USERS.admin,
      base({ 'POST /accommodation/requests/30/allocate': () => [200, { request: stay({ status: 'allocated', allocation: { id: 8, room: { id: 2, name: 'A-201' } } }) }] })
    );
    renderAt('/admin/hostel');
    const select = await screen.findByRole('combobox', { name: 'Room for Ali Raza' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose a room', 'A-201']);
    await userEvent.selectOptions(select, '2');
    await userEvent.click(screen.getByRole('button', { name: 'Place' }));
    expect(calls.find((c) => c.path === '/accommodation/requests/30/allocate').body).toEqual({ roomId: 2 });
    expect(await screen.findByText('Ali Raza placed in A-201.')).toBeInTheDocument();
  });

  test('a full room is refused with the server\'s reason', async () => {
    loggedInAs(
      USERS.admin,
      base({ 'POST /accommodation/requests/30/allocate': () => [422, { error: { code: 'RULE_VIOLATION', message: 'This room is full on at least one night of the stay.' } }] })
    );
    renderAt('/admin/hostel');
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Room for Ali Raza' }), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Place' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This room is full on at least one night of the stay.');
  });

  test('adding a dormitory sends its beds', async () => {
    const calls = loggedInAs(USERS.admin, base({ 'POST /rooms': (body) => [201, { room: room({ ...body, id: 9 }) }] }));
    renderAt('/admin/hostel');
    const form = await screen.findByRole('form', { name: 'Add a room' });
    await userEvent.type(within(form).getByLabelText('Room name'), 'C-301');
    await userEvent.selectOptions(within(form).getByLabelText('Type'), 'dormitory');
    await userEvent.clear(within(form).getByLabelText('Beds (3 to 12)'));
    await userEvent.type(within(form).getByLabelText('Beds (3 to 12)'), '6');
    await userEvent.click(within(form).getByRole('button', { name: 'Add room' }));
    expect(calls.find((c) => c.method === 'POST' && c.path === '/rooms').body).toEqual({ name: 'C-301', type: 'dormitory', gender: 'female', capacity: 6 });
    expect(await screen.findByText('Room C-301 added.')).toBeInTheDocument();
  });
});
