// Database guarantees for the event chat (060_chat.sql): the second line of
// defence behind ChatService (SDS 4.4).
const pool = require('../../server/src/db/pool');

afterAll(() => pool.end());

let n = 0;
const unique = (prefix) => `${prefix}.${process.pid}.${Date.now()}.${(n += 1)}`;

async function errorFrom(sql, params = []) {
  try {
    await pool.query(sql, params);
    return null;
  } catch (err) {
    return err;
  }
}

let organizerId;
let day = 0;

async function newEvent(status) {
  day += 1;
  const d = `2033-04-${String(day).padStart(2, '0')}`;
  const { rows } = await pool.query(
    `INSERT INTO events (organizer_id, title, category, event_type, max_entries, fee, starts_at, ends_at, status)
     VALUES ($1, 'Db Chat Event', 'tech', 'individual', 50, 0, $2, $3, $4::event_status) RETURNING event_id`,
    [organizerId, `${d}T09:00+05:00`, `${d}T18:00+05:00`, status]
  );
  return rows[0].event_id;
}

const send = (eventId, body) =>
  pool.query('INSERT INTO chat_messages (event_id, sender_id, body) VALUES ($1, $2, $3) RETURNING message_id', [eventId, organizerId, body]);

beforeAll(async () => {
  const u = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role) VALUES ('Db Chat Org', $1, 'x', 'organizer') RETURNING user_id`,
    [`${unique('db.chat')}@test.pk`]
  );
  organizerId = u.rows[0].user_id;
});

describe('chat_messages', () => {
  test('text must be 1 to 1000 characters after trimming', async () => {
    const eventId = await newEvent('published');
    expect((await errorFrom('INSERT INTO chat_messages (event_id, sender_id, body) VALUES ($1, $2, $3)', [eventId, organizerId, '   '])).constraint).toBe('chat_messages_body_length');
    expect((await errorFrom('INSERT INTO chat_messages (event_id, sender_id, body) VALUES ($1, $2, $3)', [eventId, organizerId, 'x'.repeat(1001)])).code).toBe('22001');
    await expect(send(eventId, 'x'.repeat(1000))).resolves.toBeTruthy();
  });

  test('no new messages in draft, completed or cancelled events', async () => {
    for (const [status, constraint] of [['draft', 'chat_messages_event_published'], ['completed', 'chat_messages_read_only'], ['cancelled', 'chat_messages_read_only']]) {
      const eventId = await newEvent(status);
      const err = await errorFrom('INSERT INTO chat_messages (event_id, sender_id, body) VALUES ($1, $2, $3)', [eventId, organizerId, 'hi']);
      expect(err.constraint).toBe(constraint);
    }
  });

  test('a message can be soft-deleted but never edited or restored', async () => {
    const eventId = await newEvent('ongoing');
    const id = (await send(eventId, 'hello')).rows[0].message_id;
    expect((await errorFrom('UPDATE chat_messages SET body = $2 WHERE message_id = $1', [id, 'changed'])).constraint).toBe('chat_messages_immutable');
    expect((await errorFrom('UPDATE chat_messages SET deleted_at = now() WHERE message_id = $1', [id])).constraint).toBe('chat_messages_deleted_pair');
    await pool.query('UPDATE chat_messages SET deleted_at = now(), deleted_by = $2 WHERE message_id = $1', [id, organizerId]);
    expect((await errorFrom('UPDATE chat_messages SET deleted_at = NULL, deleted_by = NULL WHERE message_id = $1', [id])).constraint).toBe('chat_messages_immutable');
    const row = await pool.query('SELECT body, deleted_at FROM chat_messages WHERE message_id = $1', [id]);
    expect(row.rows[0].body).toBe('hello'); // kept in the database (FR-CHAT-07)
    expect(row.rows[0].deleted_at).not.toBeNull();
  });

  test('a closed chat can still be moderated', async () => {
    const eventId = await newEvent('ongoing');
    const id = (await send(eventId, 'late spam')).rows[0].message_id;
    await pool.query(`UPDATE events SET status = 'completed' WHERE event_id = $1`, [eventId]);
    await expect(pool.query('UPDATE chat_messages SET deleted_at = now(), deleted_by = $2 WHERE message_id = $1', [id, organizerId])).resolves.toBeTruthy();
  });
});
