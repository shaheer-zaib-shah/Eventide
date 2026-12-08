// User hierarchy tests (Module 1), beside the file they test.

const bcrypt = require('bcryptjs');
const User = require('./User');
const UserFactory = require('./UserFactory');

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

