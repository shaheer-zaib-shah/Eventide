// Participant: pay for a hostel stay (FR-ACC-02).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { loggedInAs, renderAt, USERS } from '../test/appHarness';
import { stay } from '../test/stayFixtures';

afterEach(() => vi.unstubAllGlobals());

const quote = (payments = [], request = stay()) => () => [200, { request, amount: 3600, payTo: { organizerName: 'Eventide hostel (Admin)', paymentDetails: 'Meezan Bank 0101-99' }, payments }];

describe('pay for a stay', () => {
  test('shows nights × price and where to pay; the form pays for the stay', async () => {
    loggedInAs(USERS.participant, { 'GET /accommodation/requests/30/payment': quote() });
    renderAt('/payments/accommodation/30');
    expect(await screen.findByText('PKR 3,600')).toBeInTheDocument();
    expect(screen.getByText(/3 nights × PKR 1,200/)).toBeInTheDocument();
    expect(screen.getByText('Meezan Bank 0101-99')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tell us about your payment' })).toBeInTheDocument();
  });

  test('a payment already waiting is shown instead of the form', async () => {
    loggedInAs(USERS.participant, { 'GET /accommodation/requests/30/payment': quote([{ id: 9, status: 'pending', type: 'accommodation', amount: 3600, method: 'jazzcash', transactionRef: 'JC-1', createdAt: '2026-12-10T10:00:00Z' }]) });
    renderAt('/payments/accommodation/30');
    expect(await screen.findByText(/compares your reference and screenshot with the hostel's statement/)).toBeInTheDocument();
  });

  test('a stay that is not waiting for payment has nothing to pay', async () => {
    loggedInAs(USERS.participant, { 'GET /accommodation/requests/30/payment': quote([], stay({ status: 'cancelled' })) });
    renderAt('/payments/accommodation/30');
    expect(await screen.findByText(/This stay is withdrawn, so there is nothing to pay/)).toBeInTheDocument();
  });
});
