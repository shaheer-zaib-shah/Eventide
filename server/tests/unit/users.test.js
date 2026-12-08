// The User hierarchy used polymorphically (SDS 3.2) — no database needed.
const bcrypt = require('bcryptjs');
const User = require('../../src/models/users/User');
const UserFactory = require('../../src/models/users/UserFactory');
const P = require('../../src/models/users/permissions');

const hash = bcrypt.hashSync('secret123', 4);

function row(role, extra = {}) {
  return {
    user_id: 7,
    full_name: 'Test User',
    email: 'test@x.pk',
    password_hash: hash,
    role,
    gender: 'female',
    university: 'NUST',
    phone: '0300-1234567',
    company_name: 'TechCorp',
    is_active: true,
    failed_logins: 0,
    lock_seconds_left: 0,
    created_at: new Date('2026-12-01T00:00:00Z'),
    ...extra,
  };
}

describe('UserFactory', () => {
  test.each([
    ['admin', 'Admin'],
    ['organizer', 'Organizer'],
    ['participant', 'Participant'],
    ['judge', 'Judge'],
    ['sponsor', 'Sponsor'],
  ])('role %s becomes a %s that is a User', (role, className) => {
    const user = UserFactory.fromRow(row(role));
    expect(user.constructor.name).toBe(className);
    expect(user).toBeInstanceOf(User);
    expect(user.getRole()).toBe(role);
  });

  test('unknown role is refused', () => {
    expect(() => UserFactory.fromRow(row('visitor'))).toThrow('Unknown user role');
  });

  test('User itself cannot be created (abstract)', () => {
    expect(() => new User({ id: 1 })).toThrow(TypeError);
  });
});

describe('polymorphic permissions() and getDashboard()', () => {
  const users = UserFactory.ROLES.map((role) => UserFactory.fromRow(row(role)));

  test('each role has its own permission set, used through can()', () => {
    const can = (role, permission) => users.find((u) => u.getRole() === role).can(permission);
    expect(can('admin', P.USER_MANAGE)).toBe(true);
    expect(can('organizer', P.EVENT_CREATE)).toBe(true);
    expect(can('participant', P.EVENT_CREATE)).toBe(false);
    expect(can('participant', P.REGISTRATION_CREATE)).toBe(true);
    expect(can('judge', P.SCORE_SUBMIT)).toBe(true);
    expect(can('judge', P.PAYMENT_VERIFY)).toBe(false);
    expect(can('sponsor', P.SPONSORSHIP_BUY)).toBe(true);
    expect(can('organizer', P.USER_MANAGE)).toBe(false);
  });

  test('each role gets its own dashboard menu (SDS 6.2)', () => {
    const labels = Object.fromEntries(users.map((u) => [u.getRole(), u.getDashboard().menu.map((m) => m.label)]));
    expect(labels.participant).toContain('Browse events');
    expect(labels.organizer).toContain('Verify payments');
    expect(labels.judge).toEqual(['Dashboard', 'Score teams', 'Event chat', 'Leaderboards']);
    expect(labels.sponsor).toContain('Deliverables');
    expect(labels.admin).toContain('Users');
    expect(labels.sponsor).not.toContain('Event chat');
  });
});

describe('polymorphic canJoinChat(event, ctx) (BR-11)', () => {
  const event = { organizerId: 7 };
  const otherEvent = { organizerId: 99 };
  const user = (role) => UserFactory.fromRow(row(role));

  test('Admin: always', () => {
    expect(user('admin').canJoinChat(otherEvent, {})).toBe(true);
  });

  test('Organizer: only their own event', () => {
    expect(user('organizer').canJoinChat(event, {})).toBe(true);
    expect(user('organizer').canJoinChat(otherEvent, {})).toBe(false);
  });

  test('Judge: only if assigned to a round of the event', () => {
    expect(user('judge').canJoinChat(event, { isAssignedJudge: true })).toBe(true);
    expect(user('judge').canJoinChat(event, { isAssignedJudge: false })).toBe(false);
  });

  test('Participant: only with a confirmed registration', () => {
    expect(user('participant').canJoinChat(event, { hasConfirmedRegistration: true })).toBe(true);
    expect(user('participant').canJoinChat(event, { hasConfirmedRegistration: false })).toBe(false);
  });

  test('Sponsor: never', () => {
    expect(user('sponsor').canJoinChat(event, { hasConfirmedRegistration: true, isAssignedJudge: true })).toBe(false);
  });
});

describe('encapsulation and account state', () => {
  test('toPublicJSON never includes the password hash or lock data', () => {
    const json = UserFactory.fromRow(row('participant', { failed_logins: 3 })).toPublicJSON();
    expect(json).not.toHaveProperty('passwordHash');
    expect(json).not.toHaveProperty('failedLogins');
    expect(JSON.stringify(json)).not.toContain('$2');
    expect(json).toMatchObject({ role: 'participant', university: 'NUST' });
    expect(json).not.toHaveProperty('companyName');
  });

  test('Sponsor exposes company name, not university', () => {
    const json = UserFactory.fromRow(row('sponsor')).toPublicJSON();
    expect(json.companyName).toBe('TechCorp');
    expect(json).not.toHaveProperty('university');
  });

  test('verifyPassword checks against the bcrypt hash', async () => {
    const user = UserFactory.fromRow(row('judge'));
    await expect(user.verifyPassword('secret123')).resolves.toBe(true);
    await expect(user.verifyPassword('wrong-pass1')).resolves.toBe(false);
  });

  test('lock state comes from the seconds the database reports, minutes rounded up', () => {
    const locked = UserFactory.fromRow(row('participant', { lock_seconds_left: 850 }));
    expect(locked.isLocked()).toBe(true);
    expect(locked.minutesUntilUnlock()).toBe(15);
    const open = UserFactory.fromRow(row('participant', { lock_seconds_left: 0 }));
    expect(open.isLocked()).toBe(false);
    expect(open.minutesUntilUnlock()).toBe(0);
  });
});
