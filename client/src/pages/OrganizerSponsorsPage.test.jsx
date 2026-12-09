// Organizer: sponsors and deliverables of own events (FR-SPN-04).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';
import { EVENT, sponsorship } from '../test/sponsorFixtures';

afterEach(() => vi.unstubAllGlobals());

describe('organizer sponsors page', () => {
  test('changing a deliverable saves it at once and says so', async () => {
    const calls = loggedInAs(USERS.organizer, {
      'GET /events/mine': () => [200, { events: [EVENT] }],
      'GET /sponsorships': () => [200, { sponsorships: [sponsorship(), sponsorship({ id: 9, status: 'pending_payment', sponsor: { id: 41, name: 'Bilal', companyName: 'Orbit' }, deliverables: [], progress: { delivered: 0, total: 0 } })] }],
      'PATCH /deliverables/13': (body) => [200, { sponsorship: sponsorship({ deliverables: sponsorship().deliverables.map((d) => (d.id === 13 ? { ...d, status: body.status } : d)), progress: { delivered: 2, total: 3 } }) }],
    });
    renderAt('/organizer/sponsors');
    const select = await screen.findByRole('combobox', { name: 'Status of 4 social media posts for Nexa Tech' });
    await userEvent.selectOptions(select, 'delivered');
    expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ status: 'delivered' });
    expect(await screen.findByText('4 social media posts for Nexa Tech: Delivered.')).toBeInTheDocument();
    expect(screen.getByText('2 of 3 delivered')).toBeInTheDocument();
    expect(screen.getByText('Listed once the payment is verified.')).toBeInTheDocument();
  });

  test('choosing an event filters the list on the server', async () => {
    const calls = loggedInAs(USERS.organizer, { 'GET /events/mine': () => [200, { events: [EVENT] }], 'GET /sponsorships': () => [200, { sponsorships: [] }] });
    renderAt('/organizer/sponsors');
    expect(await screen.findByText('No sponsors yet for your events.')).toBeInTheDocument();
    await userEvent.selectOptions(await screen.findByLabelText('Event'), 'Hackathon Sprint');
    expect(await screen.findByText('No sponsors yet for this event.')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/sponsorships?eventId=3')).toBe(true);
  });
});
