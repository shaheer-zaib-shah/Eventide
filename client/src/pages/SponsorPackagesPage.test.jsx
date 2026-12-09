// Sponsor: choose a package and accept the contract (UC-15, FR-SPN-01, FR-SPN-02).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loggedInAs, renderAt } from '../test/appHarness';
import { EVENT, PACKAGES, SPONSOR, sponsorship } from '../test/sponsorFixtures';

afterEach(() => vi.unstubAllGlobals());

const base = (extra = {}) => ({
  'GET /events': () => [200, { events: [EVENT, { ...EVENT, id: 4, title: 'Old Cup', status: 'completed' }], total: 2 }],
  'GET /sponsorship-packages': () => [200, { packages: PACKAGES }],
  ...extra,
});

describe('sponsor packages page', () => {
  test('lists packages with price, benefits and slots left; a sold-out one cannot be chosen; closed events are not offered', async () => {
    loggedInAs(SPONSOR, base());
    renderAt('/sponsor/packages');
    const gold = await screen.findByRole('article', { name: 'Gold' });
    expect(within(gold).getByText('1 of 2 left')).toBeInTheDocument();
    expect(within(gold).getByText('Stall at the venue')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Title is sold out' })).toBeDisabled();
    expect(within(screen.getByRole('article', { name: 'Media Partner' })).getByText('Free (in kind)')).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Old Cup/ })).not.toBeInTheDocument();
  });

  test('the contract must be accepted before anything is sent', async () => {
    const calls = loggedInAs(SPONSOR, base());
    renderAt('/sponsor/packages');
    await userEvent.click(await screen.findByRole('button', { name: 'Choose Gold' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm and go to payment' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Accept the contract terms to continue.');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  test('accepting sends the event, package and acceptance, then opens the payment page', async () => {
    const calls = loggedInAs(
      SPONSOR,
      base({
        'POST /sponsorships': () => [201, { sponsorship: sponsorship({ status: 'pending_payment', deliverables: [], progress: { delivered: 0, total: 0 } }) }],
        'GET /sponsorships/7/payment': () => [200, { sponsorship: sponsorship({ status: 'pending_payment' }), amount: 250000, payTo: { organizerName: 'Sana Malik', paymentDetails: 'Meezan 0101' }, payments: [] }],
      })
    );
    renderAt('/sponsor/packages');
    await userEvent.click(await screen.findByRole('button', { name: 'Choose Gold' }));
    await userEvent.click(screen.getByLabelText('I accept the contract terms on behalf of my company.'));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm and go to payment' }));
    expect(calls.find((c) => c.method === 'POST').body).toEqual({ eventId: 3, packageId: 2, acceptTerms: true });
    expect(await screen.findByRole('heading', { name: 'Pay for the Gold sponsorship' })).toBeInTheDocument();
  });

  test('sold out meanwhile: the message is shown and the slots are fetched again', async () => {
    const calls = loggedInAs(SPONSOR, base({ 'POST /sponsorships': () => [409, { error: { code: 'CONFLICT', message: 'Package sold out' } }] }));
    renderAt('/sponsor/packages');
    await userEvent.click(await screen.findByRole('button', { name: 'Choose Gold' }));
    await userEvent.click(screen.getByLabelText('I accept the contract terms on behalf of my company.'));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm and go to payment' }));
    expect(await screen.findByText('Package sold out')).toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith('/sponsorship-packages')).length).toBeGreaterThan(1);
  });
});
