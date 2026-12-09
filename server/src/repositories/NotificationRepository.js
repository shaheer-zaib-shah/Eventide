// Notifications and the people they go to (SRS 3.7). Only SQL lives here.
const BaseRepository = require('./BaseRepository');

const toJSON = (r) => ({
  id: r.notification_id,
  kind: r.kind,
  title: r.title,
  body: r.body,
  link: r.link,
  createdAt: r.created_at,
  read: r.read_at !== null,
});

class NotificationRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'notifications', idColumn: 'notification_id' });
  }

  // One row per user; returns the user IDs written.
  async addMany(userIds, { kind, title, body = '', link = null }, client = null) {
    if (userIds.length === 0) return [];
    const rows = await this.query(
      `INSERT INTO notifications (user_id, kind, title, body, link)
       SELECT u, $2::notification_kind, $3, $4, $5 FROM unnest($1::int[]) AS u
       RETURNING user_id`,
      [userIds, kind, title, body, link],
      client
    );
    return rows.map((r) => r.user_id);
  }

  async latestFor(userId, limit = 30, client = null) {
    const rows = await this.query(
      `SELECT notification_id, kind, title, body, link, created_at, read_at
         FROM notifications WHERE user_id = $1 ORDER BY notification_id DESC LIMIT $2`,
      [userId, limit],
      client
    );
    return rows.map(toJSON);
  }

  async unreadCount(userId, client = null) {
    const rows = await this.query('SELECT count(*)::INT AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [userId], client);
    return rows[0].n;
  }

  // Marks one of the user's notifications read; false if it is not theirs.
  async markRead(userId, notificationId, client = null) {
    const rows = await this.query(
      `UPDATE notifications SET read_at = COALESCE(read_at, now())
        WHERE notification_id = $1 AND user_id = $2 RETURNING notification_id`,
      [notificationId, userId],
      client
    );
    return rows.length > 0;
  }

  async markAllRead(userId, client = null) {
    await this.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [userId], client);
  }

  // ---- who to tell ------------------------------------------------------------------

  // Everyone in a registration (the participant, or the whole team).
  async registrationMembers(registrationId, client = null) {
    const rows = await this.query('SELECT user_id FROM registration_members WHERE registration_id = $1', [registrationId], client);
    return rows.map((r) => r.user_id);
  }

  // Everyone with a confirmed registration in an event.
  async activeAdmins(client = null) {
    const rows = await this.query("SELECT user_id FROM users WHERE role = 'admin' AND is_active", [], client);
    return rows.map((r) => r.user_id);
  }

  async confirmedParticipants(eventId, client = null) {
    const rows = await this.query(
      `SELECT DISTINCT rm.user_id
         FROM registration_members rm JOIN registrations r ON r.registration_id = rm.registration_id
        WHERE rm.event_id = $1 AND rm.is_active AND r.status = 'confirmed'`,
      [eventId],
      client
    );
    return rows.map((r) => r.user_id);
  }
}

module.exports = NotificationRepository;
