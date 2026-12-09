// Leaderboards (UC-09) against a fake API.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';
import { boardRow, eventSummary, round } from '../test/judgingFixtures';

afterEach(() => vi.unstubAllGlobals());

const list = () => [
  200,
  {
    events: [{ ...eventSummary, rounds: [{ id: 41, name: 'Round 1', order: 1, resultsPublished: false }, { id: 42, name: 'Final', order: 2, resultsPublished: true }] }],
  },
];

describe('leaderboards', () => {
  test('a published final round shows the podium and shared ranks', async () => {
    loggedInAs(USERS.participant, {
      'GET /leaderboards': list,
      'GET /rounds/42/leaderboard': () => [
        200,
        {
          event: eventSummary,
          round: round({ id: 42, name: 'Final', order: 2, resultsPublished: true }),
          leaderboard: [boardRow(1, 'Null Pointers', 9.05, 1), boardRow(2, 'Byte Me', 8.5, 2), boardRow(3, 'Git Pushers', 8.5, 2), boardRow(4, 'Lambda Lions', null, null, 0)],
        },
      ],
    });
    renderAt('/leaderboards');
    const podium = await screen.findByRole('region', { name: 'Winners' });
    expect(within(podium).getByText('Winner')).toBeInTheDocument();
    expect(within(podium).getAllByText('Second')).toHaveLength(2);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual(['1', '2', '2', '—']);
    expect(within(rows[3]).getByText('Not scored')).toBeInTheDocument();
  });

  test('an unpublished round says who can see it and has no podium', async () => {
    loggedInAs(USERS.organizer, {
      'GET /leaderboards': list,
      'GET /rounds/42/leaderboard': () => [200, { event: eventSummary, round: round({ id: 42, resultsPublished: true, order: 2 }), leaderboard: [] }],
      'GET /rounds/41/leaderboard': () => [200, { event: eventSummary, round: round(), leaderboard: [boardRow(1, 'Byte Me', 8.5, 1)] }],
    });
    renderAt('/leaderboards');
    await userEvent.click(await screen.findByRole('button', { name: 'Round 1 · draft' }));
    expect(await screen.findByText(/Only the organizer, the judges of this round and admins see this/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Winners' })).not.toBeInTheDocument();
  });

  test('nothing published yet', async () => {
    loggedInAs(USERS.participant, { 'GET /leaderboards': () => [200, { events: [] }] });
    renderAt('/leaderboards');
    expect(await screen.findByText('No results have been published yet.')).toBeInTheDocument();
  });
});
