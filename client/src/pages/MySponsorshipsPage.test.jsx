// Sponsor: own sponsorships and deliverable progress (UC-16, FR-SPN-04).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loggedInAs, renderAt } from '../test/appHarness';
import { SPONSOR, sponsorship } from '../test/sponsorFixtures';

afterEach(() => vi.unstubAllGlobals());

describe('my sponsorships page', () => {
  test('an active sponsorship shows its deliverables and progress', async () => {
    loggedInAs(SPONSOR, { 'GET /sponsorships/mine': () => [200, { sponsorships: [sponsorship()] }] });
    renderAt('/sponsor/deliverables');
    const card = await screen.findByRole('article', { name: 'Gold · Hackathon Sprint' });
    expect(within(card).getByText('Active')).toBeInTheDocument();
    expect(within(card).getByText('1 of 3 delivered')).toBeInTheDocument();
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(within(card).getByText('In progress')).toBeInTheDocument();
  });

  test('a pending sponsorship links to payment and can be withdrawn', async () => {
    const pending = sponsorship({ id: 8, status: 'pending_payment', deliverables: [], progress: { delivered: 0, total: 0 } });
    const calls = loggedInAs(SPONSOR, {
      'GET /sponsorships/mine': () => [200, { sponsorships: [pending] }],
      'POST /sponsorships/8/cancel': () => [200, { sponsorship: { ...pending, status: 'cancelled' } }],
    });
    renderAt('/sponsor/deliverables');
    expect(await screen.findByRole('link', { name: 'Pay for the Gold sponsorship of Hackathon Sprint' })).toHaveAttribute('href', '/payments/sponsorships/8');
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(calls.some((c) => c.method === 'POST' && c.path === '/sponsorships/8/cancel')).toBe(true);
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
  });

  test('no sponsorships yet points to the packages', async () => {
    loggedInAs(SPONSOR, { 'GET /sponsorships/mine': () => [200, { sponsorships: [] }] });
    renderAt('/sponsor/deliverables');
    expect(await screen.findByRole('link', { name: 'Choose a package' })).toHaveAttribute('href', '/sponsor/packages');
  });
});
