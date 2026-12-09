// Database guarantees for notifications (070_notifications.sql).
const pool = require('../../server/src/db/pool');

afterAll(() => pool.end());

async function errorFrom(sql, params = []) {
  try {
    await pool.query(sql, params);
    return null;
  } catch (err) {
    return err;
  }
}

let userId;

beforeAll(async () => {
  const { rows } = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role) VALUES ('Db Notify', $1, 'x', 'organizer') RETURNING user_id`,
    [`db.notify.${process.pid}.${Date.now()}@test.pk`]
  );
  userId = rows[0].user_id;
});

describe('notifications', () => {
  test('a notification is unread until read_at is set', async () => {
    const { rows } = await pool.query(
      `INSERT INTO notifications (user_id, kind, title, link) VALUES ($1, 'payment_verified', 'Payment verified', '/participant/registrations') RETURNING read_at`,
      [userId]
    );
    expect(rows[0].read_at).toBeNull();
  });

  test('blank titles, unknown kinds and outside links are refused', async () => {
    expect((await errorFrom(`INSERT INTO notifications (user_id, kind, title) VALUES ($1, 'payment_verified', '  ')`, [userId])).constraint).toBe('notifications_title_not_blank');
    expect((await errorFrom(`INSERT INTO notifications (user_id, kind, title) VALUES ($1, 'party', 'x')`, [userId])).code).toBe('22P02');
    expect((await errorFrom(`INSERT INTO notifications (user_id, kind, title, link) VALUES ($1, 'payment_verified', 'x', 'https://evil.example')`, [userId])).constraint).toBe('notifications_link_internal');
  });
});
