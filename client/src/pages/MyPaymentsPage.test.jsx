// Payment history (FR-PAY-06) against a fake API.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';
import { payment, teamRegistration } from '../test/paymentFixtures';

afterEach(() => vi.unstubAllGlobals());

describe('payment history', () => {
  test('lists payments with reasons and notes; Pay now for a registration still waiting', async () => {
    loggedInAs(USERS.participant, {
      'GET /payments/mine': () => [
        200,
        {
          payments: [
            payment({ status: 'rejected', rejectionReason: 'Amount was PKR 500, not PKR 2,000.' }),
            payment({ id: 502, status: 'refund_pending', transactionRef: 'HBL-1', registration: { id: 299, kind: 'individual', eventTitle: 'Design Sprint' } }),
          ],
          total: 2,
        },
      ],
      'GET /registrations/mine': () => [200, { registrations: [teamRegistration()] }],
    });
    renderAt('/payments');
    expect(await screen.findByText('Organizer: "Amount was PKR 500, not PKR 2,000."')).toBeInTheDocument();
    expect(screen.getByText(/the organizer returns the money outside Eventide/)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Pay now for Hackathon Sprint' })).toHaveAttribute('href', '/payments/registrations/301');

    await userEvent.click(screen.getByRole('button', { name: 'Refund due' }));
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(2); // header + one
    expect(within(rows[1]).getByText('Design Sprint')).toBeInTheDocument();
  });

  test('no Pay now while a payment for that registration is being checked', async () => {
    loggedInAs(USERS.participant, {
      'GET /payments/mine': () => [200, { payments: [payment()], total: 1 }],
      'GET /registrations/mine': () => [200, { registrations: [teamRegistration()] }],
    });
    renderAt('/payments');
    expect(await screen.findByText('Your place is kept while the organizer checks it.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Pay now/ })).not.toBeInTheDocument();
  });
});
