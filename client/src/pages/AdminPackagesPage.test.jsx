// Admin: edit sponsorship packages (FR-SPN-01).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';
import { PACKAGES } from '../test/sponsorFixtures';

afterEach(() => vi.unstubAllGlobals());

describe('admin packages page', () => {
  test('the Admin edits the Gold price; price, slots and benefits are sent', async () => {
    let list = PACKAGES;
    const calls = loggedInAs(USERS.admin, {
      'GET /sponsorship-packages': () => [200, { packages: list }],
      'PATCH /sponsorship-packages/2': (body) => {
        list = list.map((p) => (p.id === 2 ? { ...p, ...body } : p));
        return [200, { package: list.find((p) => p.id === 2) }];
      },
    });
    renderAt('/admin/packages');
    const price = await screen.findByLabelText('Price of Gold in PKR');
    await userEvent.clear(price);
    await userEvent.type(price, '275000');
    await userEvent.click(screen.getByRole('button', { name: 'Save Gold' }));
    expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ price: 275000, maxSponsors: 2, benefits: ['Logo on the event page', 'Stall at the venue', '4 social media posts'] });
    expect(await screen.findByText('Gold saved.')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('275000')).toBeInTheDocument();
  });

  test("the server's field message is shown beside the row", async () => {
    loggedInAs(USERS.admin, {
      'GET /sponsorship-packages': () => [200, { packages: PACKAGES }],
      'PATCH /sponsorship-packages/2': () => [400, { error: { code: 'VALIDATION_ERROR', message: 'benefits: each benefit must be different', details: { field: 'benefits', fields: { benefits: 'each benefit must be different' } } } }],
    });
    renderAt('/admin/packages');
    await userEvent.click(await screen.findByRole('button', { name: 'Save Gold' }));
    expect(await screen.findByText('each benefit must be different')).toBeInTheDocument();
  });
});
