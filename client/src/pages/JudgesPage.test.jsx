// Organizer: judges and publishing (FR-JDG-01, FR-JDG-05) against a fake API.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';
import { eventSummary, round } from '../test/judgingFixtures';

afterEach(() => vi.unstubAllGlobals());

const IMRAN = { assignmentId: 1, judgeId: 12, name: 'Dr. Imran Qureshi', email: 'imran@eventide.pk', sheetsDone: 3 };
const judging = (judges = [IMRAN], extra = {}) => ({ event: eventSummary, rounds: [{ ...round(), judges, entries: 6, scoredEntries: 3, ...extra }] });

function api(extra = {}) {
  return loggedInAs(USERS.organizer, {
    'GET /events/mine': () => [200, { events: [{ ...eventSummary }] }],
    'GET /judges': () => [200, { judges: [{ id: 12, fullName: 'Dr. Imran Qureshi' }, { id: 13, fullName: 'Ms. Ayesha Siddiqui' }] }],
    'GET /events/21/judging': () => [200, judging()],
    ...extra,
  });
}

describe('judges and results', () => {
  test('shows judges with progress; assigns another judge', async () => {
    const calls = api({ 'POST /rounds/41/judges': () => [201, judging([IMRAN, { assignmentId: 2, judgeId: 13, name: 'Ms. Ayesha Siddiqui', sheetsDone: 0 }])] });
    renderAt('/organizer/judges');
    expect(await screen.findByText('Dr. Imran Qureshi')).toBeInTheDocument();
    expect(screen.getByText('3 of 6 entries scored so far')).toBeInTheDocument();
    // A judge who has scored cannot be removed.
    expect(screen.queryByRole('button', { name: 'Remove Dr. Imran Qureshi' })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Add a judge'), '13');
    await userEvent.click(screen.getByRole('button', { name: 'Assign' }));
    expect(await screen.findByRole('button', { name: 'Remove Ms. Ayesha Siddiqui' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST').body).toEqual({ judgeId: 13 });
  });

  test('publishing asks first, warns about unscored entries, then locks the round', async () => {
    let published = false;
    api({
      'GET /events/21/judging': () => [200, judging([IMRAN], published ? { resultsPublished: true } : {})],
      'POST /rounds/41/publish': () => {
        published = true;
        return [200, { winners: [] }];
      },
    });
    renderAt('/organizer/judges');
    await userEvent.click(await screen.findByRole('button', { name: 'Publish results' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('3 entries have no score yet');
    expect(dialog).toHaveTextContent('This is the final round');
    await userEvent.click(screen.getByRole('button', { name: 'Publish and lock' }));
    expect(await screen.findByText('Results of Round 1: Prototype published.')).toBeInTheDocument();
    expect(screen.getByText('Results published')).toBeInTheDocument();
    expect(screen.queryByLabelText('Add a judge')).not.toBeInTheDocument();
  });
});
