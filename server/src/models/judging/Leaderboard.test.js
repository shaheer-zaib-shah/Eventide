// Leaderboard: averages, competition ranks and winners (FR-JDG-04, FR-JDG-05).
const Leaderboard = require('./Leaderboard');

const entries = [
  { registrationId: 1, name: 'Byte Me', kind: 'team' },
  { registrationId: 2, name: 'Null Pointers', kind: 'team' },
  { registrationId: 3, name: 'Git Pushers', kind: 'team' },
  { registrationId: 4, name: 'Lambda Lions', kind: 'team' },
  { registrationId: 5, name: 'Stack Smashers', kind: 'team' },
];

test('judges 8.0 and 9.0 -> 8.50 (SRS acceptance)', () => {
  const board = Leaderboard.compute([{ registrationId: 1, total: 8 }, { registrationId: 1, total: 9 }], entries.slice(0, 1));
  expect(board.rowFor(1)).toMatchObject({ score: 8.5, judgesScored: 2, rank: 1 });
});

test('two entries on 8.50 both rank 1, the next ranks 3; unscored entries are listed last, unranked', () => {
  const board = Leaderboard.compute(
    [
      { registrationId: 1, total: 8 },
      { registrationId: 1, total: 9 },
      { registrationId: 2, total: 8.5 },
      { registrationId: 3, total: 7.954 },
      { registrationId: 5, total: 9.9 },
    ],
    entries
  );
  expect(board.toJSON().map((r) => [r.name, r.score, r.rank])).toEqual([
    ['Stack Smashers', 9.9, 1],
    ['Byte Me', 8.5, 2],
    ['Null Pointers', 8.5, 2],
    ['Git Pushers', 7.95, 4],
    ['Lambda Lions', null, null],
  ]);
  expect(board.rankedCount()).toBe(4);
});

test('winners are places 1 to 3, ties included', () => {
  const board = Leaderboard.compute(
    [
      { registrationId: 1, total: 9 },
      { registrationId: 2, total: 9 },
      { registrationId: 3, total: 8 },
      { registrationId: 4, total: 7 },
    ],
    entries
  );
  expect(board.winners()).toEqual([
    { registrationId: 1, place: 1, score: 9 },
    { registrationId: 2, place: 1, score: 9 },
    { registrationId: 3, place: 3, score: 8 },
  ]);
});
