// Unit tests for the Module 3 models and the hold-expiry job (no database).
const Team = require('../../src/models/registrations/Team');
const Registration = require('../../src/models/registrations/Registration');
const RegistrationFactory = require('../../src/models/registrations/RegistrationFactory');
const HoldExpiryJob = require('../../src/services/HoldExpiryJob');
const { ConflictError, RuleViolationError } = require('../../src/errors');

const person = (id, fullName = `Person ${id}`) => ({ id, fullName, email: `p${id}@test.pk` });

// The parts of an Event the registration rules use.
function fakeEvent({ type = 'team', min = 3, max = 5, open = true, status = 'published', fee = 500 } = {}) {
  return {
    type,
    status,
    isRegistrationOpen: () => open,
    teamLimits: () => ({ minTeamSize: min, maxTeamSize: max }),
    toSummaryJSON: () => ({ id: 9, title: 'Unit Event', type, status, fee, startsAt: '2030-01-01T09:00:00Z', endsAt: '2030-01-01T12:00:00Z' }),
  };
}

const existing = (overrides = {}) => ({ entriesLeft: 5, activeMembers: new Map(), teamNameTaken: false, ...overrides });

function team(size, event = fakeEvent()) {
  const people = Array.from({ length: size }, (_, i) => person(i + 1));
  return RegistrationFactory.create({ event, leader: people[0], teamName: 'Byte Me', members: people.slice(1) });
}

describe('Team', () => {
  test('size, members and the leader flag', () => {
    const t = new Team({ name: '  Byte Me ', leaderId: 1, members: [person(1), person(2)] });
    expect(t.name).toBe('Byte Me');
    expect(t.size()).toBe(2);
    expect(t.hasMember(2)).toBe(true);
    expect(t.hasMember(3)).toBe(false);
    expect(t.members().map((m) => m.isLeader)).toEqual([true, false]);
  });
});

describe('Registration subclasses', () => {
  test('the factory picks the subclass; seats = 1 or the team size', () => {
    const solo = RegistrationFactory.create({ event: fakeEvent({ type: 'individual' }), leader: person(1) });
    expect(solo.kind()).toBe('individual');
    expect(solo.seatCount()).toBe(1);
    expect(team(4).kind()).toBe('team');
    expect(team(4).seatCount()).toBe(4);
    expect(() => new Registration({ event: {} })).toThrow(/abstract/);
  });

  test('team size outside the limits -> 422 naming the range', () => {
    expect(() => team(6).validate(fakeEvent(), existing())).toThrow(new RuleViolationError('Team size must be 3 to 5, including the leader; this team has 6.'));
    expect(() => team(2, fakeEvent({ min: 3, max: 3 })).validate(fakeEvent({ min: 3, max: 3 }), existing())).toThrow(/^Team size must be 3,/);
    expect(() => team(3).validate(fakeEvent(), existing())).not.toThrow();
  });

  test('rules run in order: closed, kind, size, members, name, full', () => {
    const reg = team(6);
    expect(() => reg.validate(fakeEvent({ open: false, status: 'draft' }), existing())).toThrow(/draft/);
    const solo = RegistrationFactory.create({ event: fakeEvent({ type: 'individual' }), leader: person(1) });
    expect(() => solo.validate(fakeEvent({ type: 'team' }), existing())).toThrow(/team event/);
    // size is reported before a full event
    expect(() => reg.validate(fakeEvent(), existing({ entriesLeft: 0 }))).toThrow(/Team size/);

    const ok = team(3);
    const taken = existing({ activeMembers: new Map([[2, 77]]), teamNameTaken: true, entriesLeft: 0 });
    expect(() => ok.validate(fakeEvent(), taken)).toThrow(new ConflictError('Person 2 (p2@test.pk) is already registered for this event.'));
    expect(() => ok.validate(fakeEvent(), existing({ teamNameTaken: true, entriesLeft: 0 }))).toThrow(/team named "Byte Me"/);
    expect(() => ok.validate(fakeEvent(), existing({ entriesLeft: 0 }))).toThrow(new RuleViolationError('Event is full.'));
  });

  test('the leader already registered reads "You are already registered"', () => {
    const solo = RegistrationFactory.create({ event: fakeEvent({ type: 'individual' }), leader: person(1) });
    expect(() => solo.validate(fakeEvent({ type: 'individual' }), existing({ activeMembers: new Map([[1, 5]]) }))).toThrow(
      'You are already registered for this event.'
    );
  });

  test('only the owner cancels, only while active and before the start', () => {
    const row = {
      registration_id: 3,
      event_id: 9,
      team_id: 4,
      team_name: 'Byte Me',
      status: 'pending_payment',
      hold_expires_at: '2030-01-01T00:00:00Z',
      event_title: 'Unit Event',
      event_type: 'team',
      event_status: 'published',
      event_fee: '500.00',
      event_starts_at: '2030-01-01T09:00:00Z',
      event_ends_at: '2030-01-01T12:00:00Z',
    };
    const members = [{ ...person(1), isLeader: true }, { ...person(2), isLeader: false }];
    const reg = RegistrationFactory.fromRow(row, members);
    expect(reg.kind()).toBe('team');
    expect(reg.toJSON()).toMatchObject({ seatCount: 2, team: { name: 'Byte Me', leaderId: 1 }, event: { fee: 500 } });
    expect(reg.canBeCancelledBy({ getId: () => 1 })).toBe(true);
    expect(reg.canBeCancelledBy({ getId: () => 2 })).toBe(false);
    expect(() => reg.assertCancellable(new Date('2029-12-31T00:00:00Z'))).not.toThrow();
    expect(() => reg.assertCancellable(new Date('2030-01-01T10:00:00Z'))).toThrow(/already started/);
    const cancelled = RegistrationFactory.fromRow({ ...row, status: 'cancelled' }, members);
    expect(() => cancelled.assertCancellable(new Date('2029-12-31T00:00:00Z'))).toThrow(/already cancelled/);
  });
});

describe('HoldExpiryJob', () => {
  const quietLog = { info: jest.fn(), error: jest.fn() };

  test('runOnce reports what expired', async () => {
    const service = { expireHolds: jest.fn().mockResolvedValue([{ eventId: 1, expired: 2 }]) };
    const job = new HoldExpiryJob({ registrationService: service, log: quietLog });
    expect(await job.runOnce()).toEqual([{ eventId: 1, expired: 2 }]);
    expect(quietLog.info).toHaveBeenCalledWith(expect.stringContaining('expired 2'));
  });

  test('a failed run is logged, never thrown, so the timer keeps going', async () => {
    const service = { expireHolds: jest.fn().mockRejectedValue(new Error('db down')) };
    const job = new HoldExpiryJob({ registrationService: service, log: quietLog });
    await expect(job.runOnce()).resolves.toEqual([]);
    expect(quietLog.error).toHaveBeenCalled();
  });

  test('start runs at once and then on the interval; stop ends it', async () => {
    jest.useFakeTimers();
    const service = { expireHolds: jest.fn().mockResolvedValue([]) };
    const job = new HoldExpiryJob({ registrationService: service, intervalMs: 1000, log: quietLog });
    job.start();
    job.start(); // a second start does nothing
    expect(service.expireHolds).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(3000);
    expect(service.expireHolds).toHaveBeenCalledTimes(4);
    job.stop();
    jest.advanceTimersByTime(3000);
    expect(service.expireHolds).toHaveBeenCalledTimes(4);
    jest.useRealTimers();
  });
});
