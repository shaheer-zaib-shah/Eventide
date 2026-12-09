// ScoringService rules with fake repositories (no database).
const ScoringService = require('./ScoringService');
const Event = require('../models/events/Event');
const { EventRound, Criterion } = require('../models/events/EventRound');
const TimeSlot = require('../models/events/TimeSlot');
const P = require('../models/users/permissions');
const { ForbiddenError, RuleViolationError, ConflictError, ValidationError } = require('../errors');

const user = (id, role, perms) => ({ getId: () => id, getRole: () => role, can: (p) => perms.includes(p) });
const organizer = user(7, 'organizer', [P.JUDGE_ASSIGN, P.RESULTS_PUBLISH]);
const otherOrganizer = user(8, 'organizer', [P.JUDGE_ASSIGN, P.RESULTS_PUBLISH]);
const judge = user(12, 'judge', [P.SCORE_SUBMIT]);
const participant = user(4, 'participant', [P.REGISTRATION_CREATE]);

const slot = new TimeSlot('2030-03-12T09:00:00+05:00', '2030-03-12T12:00:00+05:00');
const criteria = [new Criterion({ id: 1, name: 'Idea', maxMarks: 10, weight: 50 }), new Criterion({ id: 2, name: 'Demo', maxMarks: 10, weight: 50 })];

function makeEvent({ status = 'ongoing', published = [false, false] } = {}) {
  const rounds = published.map((p, i) => new EventRound({ id: 100 + i, eventId: 1, name: `R${i + 1}`, order: i + 1, slot, venue: { id: 1, name: 'Lab' }, criteria, resultsPublished: p }));
  return {
    id: 1,
    status,
    rounds,
    isPublic: () => status !== 'draft',
    isOwnedBy: (u) => u.getId() === 7,
    toSummaryJSON: () => ({ id: 1 }),
  };
}

const reg = (id, name, status = 'confirmed') => ({
  id,
  eventId: 1,
  status,
  hasMember: (uid) => uid === 4 && id === 1,
  toJSON: () => ({ id, kind: 'individual', members: [{ fullName: name }] }),
});

function setup({ event = makeEvent(), totals = [], assigned = true, sheets = 0 } = {}) {
  const judging = {
    eventIdOfRound: async () => 1,
    findAssignment: async () => (assigned ? { id: 55, sheets } : null),
    findJudge: async (id) => (id === 12 ? { id, role: 'judge', isActive: true } : { id, role: 'organizer', isActive: true }),
    assign: jest.fn(async () => 1),
    unassign: jest.fn(),
    assignmentsForEvent: async () => new Map(),
    judgeTotals: async () => totals,
    lockRound: async () => ({ resultsPublished: false }),
    saveSheet: jest.fn(),
    markPublished: jest.fn(),
    saveWinners: jest.fn(),
    winners: async () => [],
    withTransaction: (fn) => fn('client'),
  };
  const regs = [reg(1, 'Ali Raza'), reg(2, 'Sara Khan')];
  const registrations = { listForEvent: async () => regs, findById: async (id) => regs.find((r) => r.id === id) ?? reg(id, 'X', 'pending_payment') };
  const events = { findById: async () => event };
  return { service: new ScoringService({ judgingRepository: judging, eventRepository: events, registrationRepository: registrations }), judging };
}

describe('assigning judges (FR-JDG-01)', () => {
  test('only the event organizer; only Judge accounts; not twice', async () => {
    await expect(setup().service.assignJudge(otherOrganizer, 100, 12)).rejects.toThrow(ForbiddenError);
    await expect(setup({ assigned: false }).service.assignJudge(organizer, 100, 9)).rejects.toThrow('Only Judge accounts can be assigned to a round.');
    await expect(setup({ assigned: true }).service.assignJudge(organizer, 100, 12)).rejects.toThrow(ConflictError);
    const { service, judging } = setup({ assigned: false });
    await service.assignJudge(organizer, 100, 12);
    expect(judging.assign).toHaveBeenCalledWith(100, 12, 7);
  });

  test('a judge who has scored cannot be removed', async () => {
    await expect(setup({ sheets: 2 }).service.removeJudge(organizer, 100, 12)).rejects.toThrow('This judge has already scored entries and cannot be removed.');
  });
});

describe('scoring (FR-JDG-02, FR-JDG-03)', () => {
  const good = { marks: { 1: 8, 2: 9 }, feedback: '' };

  test('an unassigned judge -> 403', async () => {
    await expect(setup({ assigned: false }).service.saveScores(judge, 100, 1, good)).rejects.toThrow('You are not assigned to this round.');
  });

  test('a mark over the maximum -> 400 naming the criterion; nothing saved', async () => {
    const { service, judging } = setup();
    await expect(service.saveScores(judge, 100, 1, { marks: { 1: 12, 2: 9 } })).rejects.toThrow(ValidationError);
    expect(judging.saveSheet).not.toHaveBeenCalled();
  });

  test('after publishing -> 422; before the event is ongoing -> 422', async () => {
    await expect(setup({ event: makeEvent({ published: [true, false] }) }).service.saveScores(judge, 100, 1, good)).rejects.toThrow('scores are locked');
    await expect(setup({ event: makeEvent({ status: 'published' }) }).service.saveScores(judge, 100, 1, good)).rejects.toThrow(RuleViolationError);
  });

  test('only confirmed entries', async () => {
    await expect(setup().service.saveScores(judge, 100, 9, good)).rejects.toThrow('Only confirmed entries can be scored.');
  });

  test('saved: returns the total and the new leaderboard', async () => {
    const { service, judging } = setup({ totals: [{ registrationId: 1, total: 8.5 }] });
    const result = await service.saveScores(judge, 100, 1, good);
    expect(judging.saveSheet).toHaveBeenCalled();
    expect(result.total).toBe(8.5);
    expect(result.leaderboard.rowFor(1)).toMatchObject({ rank: 1, score: 8.5 });
  });
});

describe('leaderboard visibility and publishing (FR-JDG-04, FR-JDG-05)', () => {
  test('before publishing: participants 403, the organizer and assigned judges see it', async () => {
    await expect(setup({ assigned: false }).service.leaderboard(participant, 100)).rejects.toThrow('not published yet');
    await expect(setup().service.leaderboard(organizer, 100)).resolves.toBeDefined();
    await expect(setup({ assigned: true }).service.leaderboard(judge, 100)).resolves.toBeDefined();
    await expect(setup({ event: makeEvent({ published: [true, false] }) }).service.leaderboard(null, 100)).resolves.toBeDefined();
  });

  test('publishing needs a scored entry; the final round records winners, earlier rounds do not', async () => {
    await expect(setup().service.publish(organizer, 101)).rejects.toThrow('No entry has been scored in this round yet.');

    const totals = [{ registrationId: 1, total: 9 }, { registrationId: 2, total: 7 }];
    const first = setup({ totals });
    await first.service.publish(organizer, 100);
    expect(first.judging.markPublished).toHaveBeenCalledWith(100, 'client');
    expect(first.judging.saveWinners).not.toHaveBeenCalled();

    const final = setup({ totals });
    await final.service.publish(organizer, 101);
    expect(final.judging.saveWinners).toHaveBeenCalledWith(1, [{ registrationId: 1, place: 1, score: 9 }, { registrationId: 2, place: 2, score: 7 }], 'client');
  });

  test('already published -> 409; a published event that is not yet ongoing -> 422', async () => {
    await expect(setup({ event: makeEvent({ published: [true, false] }) }).service.publish(organizer, 100)).rejects.toThrow(ConflictError);
    await expect(setup({ event: makeEvent({ status: 'published' }), totals: [{ registrationId: 1, total: 9 }] }).service.publish(organizer, 100)).rejects.toThrow(
      'Results can be published once the event is ongoing.'
    );
  });
});

test('Event.STATUS has the statuses the service relies on', () => {
  expect(Event.STATUS.ONGOING).toBe('ongoing');
});
