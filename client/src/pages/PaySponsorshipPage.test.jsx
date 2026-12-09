// Sponsor: pay for a sponsorship (UC-15 step 4, UC-06).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loggedInAs, renderAt } from '../test/appHarness';
import { SPONSOR, sponsorship } from '../test/sponsorFixtures';

afterEach(() => vi.unstubAllGlobals());

const quote = (payments = []) => () => [
  200,
  { sponsorship: sponsorship({ status: 'pending_payment' }), amount: 250000, payTo: { organizerName: 'Sana Malik', paymentDetails: 'Meezan Bank 0101-2233' }, payments },
];

describe('pay for a sponsorship', () => {
  test('shows the accepted price and where to pay; the form sends the sponsorship ID', async () => {
    const calls = loggedInAs(SPONSOR, {
      'GET /sponsorships/7/payment': quote(),
      'POST /payments': () => [201, { payment: { id: 90, type: 'sponsorship', amount: 250000, method: 'bank_transfer', transactionRef: 'IBFT-1234', status: 'pending' } }],
    });
    renderAt('/payments/sponsorships/7');
    expect(await screen.findByText('Meezan Bank 0101-2233')).toBeInTheDocument();
    expect(screen.getAllByText(/250,000/).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Bank transfer' }));
    await userEvent.type(screen.getByLabelText('Transaction reference'), 'IBFT-1234');
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'slip.png', { type: 'image/png' });
    await userEvent.upload(screen.getByLabelText(/Choose a screenshot/), file);
    await userEvent.click(screen.getByRole('button', { name: /Submit payment/ }));
    const sent = calls.find((c) => c.method === 'POST').body;
    expect(sent).toMatchObject({ sponsorshipId: '7', method: 'bank_transfer', transactionRef: 'IBFT-1234' });
    expect(sent.registrationId).toBeUndefined();
    expect(await screen.findByText(/your sponsorship is/i)).toBeInTheDocument();
  });

  test('a payment already waiting shows its status instead of the form', async () => {
    loggedInAs(SPONSOR, { 'GET /sponsorships/7/payment': quote([{ id: 90, type: 'sponsorship', amount: 250000, method: 'jazzcash', transactionRef: 'JC-5555', status: 'pending' }]) });
    renderAt('/payments/sponsorships/7');
    expect(await screen.findByRole('heading', { name: 'Payment sent for checking' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Transaction reference')).not.toBeInTheDocument();
  });
});
