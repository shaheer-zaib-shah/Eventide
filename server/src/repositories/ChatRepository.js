// Event chat messages, membership facts and read marks (SRS 3.6). Only SQL
// lives here; who may read, send or delete is decided in ChatService.
const BaseRepository = require('./BaseRepository');
const ChatMessage = require('../models/chat/ChatMessage');

// The sender's team in this event, if they are in one.
const TEAM_OF_SENDER = `(SELECT t.name
     FROM registration_members rm
     JOIN registrations r ON r.registration_id = rm.registration_id
     JOIN teams t ON t.team_id = r.team_id
    WHERE rm.event_id = m.event_id AND rm.user_id = m.sender_id AND rm.is_active
    LIMIT 1)`;

const MESSAGE_COLUMNS = `m.message_id, m.event_id, m.sender_id, m.body, m.sent_at, m.deleted_at,
       u.full_name, u.role, ${TEAM_OF_SENDER} AS team_name`;

class ChatRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'chat_messages', idColumn: 'message_id' });
  }

  mapRow(r) {
    return new ChatMessage({
      id: r.message_id,
      eventId: r.event_id,
      sender: { id: r.sender_id, name: r.full_name, role: r.role, teamName: r.team_name },
      body: r.body,
      sentAt: r.sent_at,
      deletedAt: r.deleted_at,
    });
  }

  // ---- membership facts (BR-15) -------------------------------------------------

  // What User.canJoinChat() needs to decide for this user and event.
  async memberContext(eventId, userId, client = null) {
    const rows = await this.query(
      `SELECT EXISTS (SELECT 1
                        FROM registration_members rm
                        JOIN registrations r ON r.registration_id = rm.registration_id
                       WHERE rm.event_id = $1 AND rm.user_id = $2 AND rm.is_active AND r.status = 'confirmed') AS confirmed,
              EXISTS (SELECT 1
                        FROM judge_assignments a
                        JOIN event_rounds er ON er.round_id = a.round_id
                       WHERE er.event_id = $1 AND a.judge_id = $2) AS judge`,
      [eventId, userId],
      client
    );
    return { hasConfirmedRegistration: rows[0].confirmed, isAssignedJudge: rows[0].judge };
  }

  // Events whose chat this user belongs to, by role, with the unread count (FR-CHAT-10).
  // Draft events have no chat yet (FR-CHAT-01).
  async chatsFor(userId, role, client = null) {
    const membership = {
      admin: 'TRUE',
      organizer: 'e.organizer_id = $1',
      judge: `EXISTS (SELECT 1 FROM judge_assignments a JOIN event_rounds er ON er.round_id = a.round_id
                       WHERE er.event_id = e.event_id AND a.judge_id = $1)`,
      participant: `EXISTS (SELECT 1 FROM registration_members rm JOIN registrations r ON r.registration_id = rm.registration_id
                             WHERE rm.event_id = e.event_id AND rm.user_id = $1 AND rm.is_active AND r.status = 'confirmed')`,
    }[role];
    if (!membership) return [];
    const rows = await this.query(
      `SELECT e.event_id, e.title, e.status, e.starts_at,
              (SELECT count(*)::INT FROM chat_messages m
                WHERE m.event_id = e.event_id AND m.deleted_at IS NULL AND m.sender_id <> $1
                  AND m.message_id > COALESCE((SELECT last_read_message_id FROM chat_reads cr
                                                WHERE cr.event_id = e.event_id AND cr.user_id = $1), 0)) AS unread,
              (SELECT max(m.sent_at) FROM chat_messages m WHERE m.event_id = e.event_id) AS last_message_at
         FROM events e
        WHERE e.status <> 'draft' AND ${membership}
        ORDER BY (e.status IN ('completed', 'cancelled')), e.starts_at`,
      [userId],
      client
    );
    return rows.map((r) => ({
      eventId: r.event_id,
      title: r.title,
      status: r.status,
      startsAt: r.starts_at,
      unread: r.unread,
      lastMessageAt: r.last_message_at,
    }));
  }

  // Everyone who can read the chat, grouped as the members panel shows them.
  async members(eventId, client = null) {
    const rows = await this.query(
      `SELECT 'organizer' AS grp, u.user_id, u.full_name, NULL::TEXT AS team_name
         FROM events e JOIN users u ON u.user_id = e.organizer_id
        WHERE e.event_id = $1
       UNION
       SELECT 'judge', u.user_id, u.full_name, NULL
         FROM judge_assignments a
         JOIN event_rounds er ON er.round_id = a.round_id
         JOIN users u ON u.user_id = a.judge_id
        WHERE er.event_id = $1
       UNION
       SELECT 'participant', u.user_id, u.full_name, t.name
         FROM registration_members rm
         JOIN registrations r ON r.registration_id = rm.registration_id
         JOIN users u ON u.user_id = rm.user_id
         LEFT JOIN teams t ON t.team_id = r.team_id
        WHERE rm.event_id = $1 AND rm.is_active AND r.status = 'confirmed'
       ORDER BY 1, 3`,
      [eventId],
      client
    );
    const groups = { organizers: [], judges: [], participants: [] };
    for (const r of rows) {
      const member = { id: r.user_id, name: r.full_name, teamName: r.team_name };
      if (r.grp === 'organizer') groups.organizers.push(member);
      else if (r.grp === 'judge') groups.judges.push(member);
      else groups.participants.push(member);
    }
    return groups;
  }

  // ---- messages ---------------------------------------------------------------------

  // Up to `limit` messages before `beforeId` (or the newest), oldest first, and
  // whether older ones exist (FR-CHAT-04).
  async page(eventId, { beforeId = null, limit = 50 } = {}, client = null) {
    const rows = await this.query(
      `SELECT ${MESSAGE_COLUMNS}
         FROM chat_messages m
         JOIN users u ON u.user_id = m.sender_id
        WHERE m.event_id = $1 AND ($2::INT IS NULL OR m.message_id < $2)
        ORDER BY m.message_id DESC
        LIMIT $3`,
      [eventId, beforeId, limit + 1],
      client
    );
    const hasMore = rows.length > limit;
    return { messages: rows.slice(0, limit).reverse().map((r) => this.mapRow(r)), hasMore };
  }

  async findMessage(messageId, client = null) {
    const rows = await this.query(
      `SELECT ${MESSAGE_COLUMNS} FROM chat_messages m JOIN users u ON u.user_id = m.sender_id WHERE m.message_id = $1`,
      [messageId],
      client
    );
    return rows[0] ? this.mapRow(rows[0]) : null;
  }

  async add(eventId, senderId, body, client = null) {
    const rows = await this.query(
      'INSERT INTO chat_messages (event_id, sender_id, body) VALUES ($1, $2, $3) RETURNING message_id',
      [eventId, senderId, body],
      client
    );
    return this.findMessage(rows[0].message_id, client);
  }

  // Soft delete: the row stays, marked with who removed it and when (FR-CHAT-07).
  async softDelete(messageId, deletedBy, client = null) {
    await this.query(
      'UPDATE chat_messages SET deleted_at = now(), deleted_by = $2 WHERE message_id = $1 AND deleted_at IS NULL',
      [messageId, deletedBy],
      client
    );
    return this.findMessage(messageId, client);
  }

  // Remembers the newest message this member has seen.
  async markRead(eventId, userId, messageId, client = null) {
    await this.query(
      `INSERT INTO chat_reads (event_id, user_id, last_read_message_id) VALUES ($1, $2, $3)
       ON CONFLICT (event_id, user_id)
       DO UPDATE SET last_read_message_id = GREATEST(chat_reads.last_read_message_id, EXCLUDED.last_read_message_id)`,
      [eventId, userId, messageId],
      client
    );
  }
}

module.exports = ChatRepository;
