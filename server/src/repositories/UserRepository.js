const BaseRepository = require('./BaseRepository');
const UserFactory = require('../models/users/UserFactory');

const USER_COLUMNS = `user_id, full_name, email, password_hash, role, gender, university, phone,
  company_name, is_active, failed_logins, created_at,
  GREATEST(0, ceil(extract(epoch FROM locked_until - now())))::int AS lock_seconds_left`;

// Profile columns a user may change, by API field name.
const PROFILE_COLUMNS = new Map([
  ['fullName', 'full_name'],
  ['phone', 'phone'],
  ['university', 'university'],
  ['companyName', 'company_name'],
]);

class UserRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'users', idColumn: 'user_id' });
  }

  mapRow(row) {
    return UserFactory.fromRow(row);
  }

  async findByEmail(email, client = null) {
    const rows = await this.query(`SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = lower($1)`, [email], client);
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  // Several accounts at once, by e-mail (any case); unknown e-mails are simply absent.
  async findByEmails(emails, client = null) {
    if (!emails.length) return [];
    const rows = await this.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = ANY($1::text[])`,
      [emails.map((e) => e.toLowerCase())],
      client
    );
    return rows.map((row) => this.mapRow(row));
  }

  async emailExists(email, client = null) {
    const rows = await this.query('SELECT 1 FROM users WHERE lower(email) = lower($1)', [email], client);
    return rows.length > 0;
  }

  async create(data, client = null) {
    const rows = await this.query(
      `INSERT INTO users (full_name, email, password_hash, role, gender, university, phone, company_name)
       VALUES ($1, lower($2), $3, $4, $5, $6, $7, $8)
       RETURNING ${USER_COLUMNS}`,
      [
        data.fullName,
        data.email,
        data.passwordHash,
        data.role,
        data.gender ?? null,
        data.university ?? null,
        data.phone ?? null,
        data.companyName ?? null,
      ],
      client
    );
    return this.mapRow(rows[0]);
  }

  // Counts one failed login in a single atomic statement (safe under concurrent
  // attempts). A lock that has already expired starts a fresh count.
  async recordFailedLogin(userId, { maxAttempts, lockMinutes }, client = null) {
    const rows = await this.query(
      `WITH next AS (
         SELECT CASE WHEN locked_until IS NOT NULL AND locked_until <= now() THEN 1
                     ELSE failed_logins + 1 END AS attempts
           FROM users WHERE user_id = $1
       )
       UPDATE users u
          SET failed_logins = next.attempts,
              locked_until  = CASE WHEN next.attempts >= $2
                                   THEN now() + make_interval(mins => $3) END
         FROM next
        WHERE u.user_id = $1
       RETURNING u.failed_logins,
                 GREATEST(0, ceil(extract(epoch FROM u.locked_until - now())))::int AS lock_seconds_left`,
      [userId, maxAttempts, lockMinutes],
      client
    );
    return { failedLogins: rows[0].failed_logins, lockSecondsLeft: rows[0].lock_seconds_left };
  }

  async resetFailedLogins(userId, client = null) {
    await this.query(
      'UPDATE users SET failed_logins = 0, locked_until = NULL WHERE user_id = $1 AND (failed_logins <> 0 OR locked_until IS NOT NULL)',
      [userId],
      client
    );
  }

  // changes: { fullName?, phone?, university?, companyName? } — only known keys are used.
  async updateProfile(userId, changes, client = null) {
    const sets = [];
    const params = [userId];
    for (const [field, column] of PROFILE_COLUMNS) {
      if (changes[field] !== undefined) {
        params.push(changes[field]);
        sets.push(`${column} = $${params.length}`);
      }
    }
    if (sets.length === 0) return this.findById(userId, client);
    const rows = await this.query(
      `UPDATE users SET ${sets.join(', ')} WHERE user_id = $1 RETURNING ${USER_COLUMNS}`,
      params,
      client
    );
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  async updatePasswordHash(userId, passwordHash, client = null) {
    await this.query('UPDATE users SET password_hash = $2 WHERE user_id = $1', [userId, passwordHash], client);
  }

  // Deactivating keeps the account and its history; reactivating also clears any lock.
  async setActive(userId, isActive, client = null) {
    const rows = await this.query(
      `UPDATE users
          SET is_active = $2,
              failed_logins = CASE WHEN $2 THEN 0 ELSE failed_logins END,
              locked_until  = CASE WHEN $2 THEN NULL ELSE locked_until END
        WHERE user_id = $1
       RETURNING ${USER_COLUMNS}`,
      [userId, isActive],
      client
    );
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  // Admin user list (FR-UM-07): search by name/e-mail, filter by role and status.
  async search({ q = null, role = null, isActive = null, limit = 20, offset = 0 } = {}, client = null) {
    // % and _ typed by the admin are searched literally, not as wildcards.
    const pattern = q ? `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%` : null;
    const where = `($1::text IS NULL OR full_name ILIKE $1 OR email ILIKE $1)
                   AND ($2::user_role IS NULL OR role = $2)
                   AND ($3::boolean IS NULL OR is_active = $3)`;
    const filters = [pattern, role, isActive];

    const [rows, countRows] = await Promise.all([
      this.query(
        `SELECT ${USER_COLUMNS} FROM users WHERE ${where}
          ORDER BY created_at DESC, user_id DESC LIMIT $4 OFFSET $5`,
        [...filters, limit, offset],
        client
      ),
      this.query(`SELECT count(*)::int AS total FROM users WHERE ${where}`, filters, client),
    ]);
    return { users: rows.map((row) => this.mapRow(row)), total: countRows[0].total };
  }
}

module.exports = UserRepository;
