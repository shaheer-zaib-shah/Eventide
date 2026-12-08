// Database guarantees for the users table (second line of defence, SDS 4.4).
const pool = require('../../src/db/pool');
const DbErrorMapper = require('../../src/errors/DbErrorMapper');
const { ConflictError, RuleViolationError } = require('../../src/errors');

afterAll(() => pool.end());

let n = 0;
const email = () => `db.${process.pid}.${Date.now()}.${(n += 1)}@test.pk`;

async function insert(fields) {
  const row = { full_name: 'Db Test', email: email(), password_hash: 'x', role: 'judge', ...fields };
  const cols = Object.keys(row);
  try {
    await pool.query(
      `INSERT INTO users (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(row)
    );
    return null;
  } catch (err) {
    return err;
  }
}

describe('users table constraints', () => {
  test('e-mail unique regardless of case -> 409 "Email already registered"', async () => {
    const address = email();
    expect(await insert({ email: address })).toBeNull();
    const err = await insert({ email: address.toUpperCase() });
    expect(err.code).toBe('23505');
    const mapped = DbErrorMapper.map(err);
    expect(mapped).toBeInstanceOf(ConflictError);
    expect(mapped.message).toBe('Email already registered');
  });

  test('participant without gender/university/phone is rejected', async () => {
    const err = await insert({ role: 'participant' });
    expect(err.constraint).toBe('users_participant_fields');
    expect(DbErrorMapper.map(err)).toBeInstanceOf(RuleViolationError);
  });

  test('sponsor without company name is rejected', async () => {
    const err = await insert({ role: 'sponsor' });
    expect(err.constraint).toBe('users_sponsor_fields');
  });

  test('malformed e-mail is rejected', async () => {
    const err = await insert({ email: 'no-at-sign' });
    expect(err.constraint).toBe('users_email_format');
  });

  test('unknown role is rejected by the enum', async () => {
    const err = await insert({ role: 'visitor' });
    expect(err.code).toBe('22P02');
  });

  test('the admin is seeded with a bcrypt hash', async () => {
    const { rows } = await pool.query(`SELECT role, password_hash FROM users WHERE email = lower($1)`, [process.env.SEED_ADMIN_EMAIL]);
    expect(rows[0].role).toBe('admin');
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$10\$/);
  });
});
