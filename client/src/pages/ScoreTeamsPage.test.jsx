// Judge scoring (UC-08) against a fake API.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';
import { entry, eventSummary, round } from '../test/judgingFixtures';

afterEach(() => vi.unstubAllGlobals());

const myRounds = () => [200, { rounds: [{ ...round(), event: eventSummary, entries: 2, scored: 1 }] }];
const sheet = (extra = {}) => () => [
  200,
  {
    event: eventSummary,
    round: round(),
    entries: [entry(301, 'Byte Me', { marks: { 1: 8.5, 2: 7, 3: 4 }, feedback: 'Nice.', total: 7.75 }), entry(302, 'Null Pointers')],
    canScore: true,
    notice: null,
    ...extra,
  },
];

describe('score teams', () => {
  test('lists entries with their state and shows saved marks with the total', async () => {
    loggedInAs(USERS.judge, { 'GET /judging/rounds': myRounds, 'GET /rounds/41/sheet': sheet() });
    renderAt('/judge/scoring');
    expect(await screen.findByRole('heading', { name: 'Byte Me' })).toBeInTheDocument();
    const list = screen.getByRole('navigation', { name: 'Entries' });
    expect(within(list).getByText('Scored')).toBeInTheDocument();
    expect(within(list).getByText('Not scored')).toBeInTheDocument();
    expect(screen.getByLabelText('Innovation')).toHaveValue('8.5');
    expect(screen.getByText('7.75')).toBeInTheDocument();
    expect(screen.getByText(/You have scored/)).toHaveTextContent('You have scored 1 of 2 entries');
  });

  test('a mark over the maximum is flagged and nothing is sent; a full sheet is saved', async () => {
    const calls = loggedInAs(USERS.judge, {
      'GET /judging/rounds': myRounds,
      'GET /rounds/41/sheet': sheet(),
      'PUT /rounds/41/scores/302': () => [200, { registrationId: 302, total: 8, leaderboard: [] }],
    });
    renderAt('/judge/scoring');
    await userEvent.click(await screen.findByRole('button', { name: /Null Pointers/ }));
    await userEvent.type(screen.getByLabelText('Innovation'), '12');
    expect(screen.getByText('0 to 10')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Technical depth'), '8');
    await userEvent.type(screen.getByLabelText('Presentation'), '4');
    await userEvent.click(screen.getByRole('button', { name: 'Save marks' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Innovation: marks must be between 0 and 10');
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    await userEvent.clear(screen.getByLabelText('Innovation'));
    await userEvent.type(screen.getByLabelText('Innovation'), '8');
    expect(screen.getByText('8.00')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Feedback for the team/), 'Solid work.');
    await userEvent.click(screen.getByRole('button', { name: 'Save marks' }));
    expect(await screen.findByText('Saved. The leaderboard is updated.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT').body).toEqual({ marks: { 1: 8, 2: 8, 3: 4 }, feedback: 'Solid work.' });
  });

  test('a published round is read-only with a notice', async () => {
    loggedInAs(USERS.judge, {
      'GET /judging/rounds': myRounds,
      'GET /rounds/41/sheet': sheet({ canScore: false, notice: 'Results of this round are published; scores are locked.' }),
    });
    renderAt('/judge/scoring');
    expect(await screen.findByText('Results of this round are published; scores are locked.')).toBeInTheDocument();
    expect(screen.getByLabelText('Innovation')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save marks' })).toBeDisabled();
  });
});
