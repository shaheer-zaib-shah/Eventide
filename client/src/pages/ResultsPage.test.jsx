// Own results (FR-JDG-06) against a fake API.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';
import { teamRegistration } from '../test/paymentFixtures';
import { eventSummary } from '../test/judgingFixtures';

afterEach(() => vi.unstubAllGlobals());

describe('your results', () => {
  test('published round: rank, score, criteria and feedback; unpublished round says so; winner banner', async () => {
    loggedInAs(USERS.participant, {
      'GET /registrations/301/results': () => [
        200,
        {
          registration: teamRegistration({ status: 'confirmed' }),
          event: eventSummary,
          place: 2,
          rounds: [
            { id: 41, name: 'Round 1: Prototype', order: 1, resultsPublished: false },
            {
              id: 42,
              name: 'Final: Demo',
              order: 2,
              resultsPublished: true,
              rank: 2,
              of: 4,
              score: 8.7,
              judgesScored: 2,
              criteria: [{ id: 5, name: 'Demo quality', weight: 50, maxMarks: 10, averageMarks: 9 }],
              feedback: ['Strongest live demo of the day.', 'Pricing slide needs real numbers.'],
            },
          ],
        },
      ],
    });
    renderAt('/participant/registrations/301/results');
    expect(await screen.findByRole('heading', { name: 'Your results · Hackathon Sprint' })).toBeInTheDocument();
    expect(screen.getByText(/Second!/)).toBeInTheDocument();
    expect(screen.getByText('8.70')).toBeInTheDocument();
    expect(screen.getByText('9 / 10')).toBeInTheDocument();
    expect(screen.getByText('Strongest live demo of the day.')).toBeInTheDocument();
    expect(screen.getByText('Results not published yet.')).toBeInTheDocument();
  });
});
