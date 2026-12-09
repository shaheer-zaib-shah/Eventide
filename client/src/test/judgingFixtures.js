// Module 5 sample data for client tests.
const CRITERIA = [
  { id: 1, name: 'Innovation', maxMarks: 10, weight: 30 },
  { id: 2, name: 'Technical depth', maxMarks: 10, weight: 40 },
  { id: 3, name: 'Presentation', maxMarks: 5, weight: 30 },
];

export const round = (overrides = {}) => ({
  id: 41,
  name: 'Round 1: Prototype',
  order: 1,
  startsAt: '2030-03-12T04:00:00Z',
  endsAt: '2030-03-12T07:00:00Z',
  criteria: CRITERIA,
  resultsPublished: false,
  ...overrides,
});

export const eventSummary = { id: 21, title: 'Hackathon Sprint', status: 'ongoing', type: 'team', startsAt: '2030-03-12T04:00:00Z' };

export const entry = (id, name, sheet = null) => ({ registrationId: id, kind: 'team', name, members: 3, sheet });

export const boardRow = (registrationId, name, score, rank, judgesScored = 2) => ({ registrationId, name, kind: 'team', score, rank, judgesScored });
