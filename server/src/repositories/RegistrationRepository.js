// Registrations, teams and their members (SRS 3.3). Only SQL lives here; the
// rules are in the Registration models and RegistrationService.
const BaseRepository = require('./BaseRepository');
const RegistrationFactory = require('../models/registrations/RegistrationFactory');

const REGISTRATION_COLUMNS = `reg.registration_id, reg.event_id, reg.team_id, reg.status, reg.seat_count,
  reg.hold_expires_at, reg.created_at, reg.cancelled_at, t.name AS team_name,
  e.title AS event_title, e.event_type, e.status AS event_status, e.fee AS event_fee,
  e.starts_at AS event_starts_at, e.ends_at AS event_ends_at`;

const FROM = `registrations reg
  JOIN events e ON e.event_id = reg.event_id
  LEFT JOIN teams t ON t.team_id = reg.team_id`;

class RegistrationRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'registrations', idColumn: 'registration_id' });
  }

  // ---- reading -------------------------------------------------------------------

  async findById(registrationId, client = null) {
    const rows = await this.query(`SELECT ${REGISTRATION_COLUMNS} FROM ${FROM} WHERE reg.registration_id = $1`, [registrationId], client);
    const [registration] = await this.#withMembers(rows, client);
    return registration ?? null;
  }

  // Every registration the user is in: alone, as leader or as a member.
  async listForUser(userId, client = null) {
    const rows = await this.query(
      `SELECT ${REGISTRATION_COLUMNS} FROM ${FROM}
        WHERE reg.registration_id IN (SELECT registration_id FROM registration_members WHERE user_id = $1)
        ORDER BY e.starts_at DESC, reg.registration_id DESC`,
      [userId],
      client
    );
    return this.#withMembers(rows, client);
  }

  // Which of these registrations have a payment waiting for the organizer
  // (FR-REG-06: such a place is kept until the payment is reviewed).
  async withPaymentUnderReview(registrationIds, client = null) {
    if (registrationIds.length === 0) return new Set();
    const rows = await this.query(
      `SELECT DISTINCT registration_id FROM payments WHERE status = 'pending' AND registration_id = ANY($1::int[])`,
      [registrationIds],
      client
    );
    return new Set(rows.map((r) => r.registration_id));
  }

  // FR-REG-08: an event's registrations for its organizer; status = null for all.
  async listForEvent(eventId, { status = null } = {}, client = null) {
    const rows = await this.query(
      `SELECT ${REGISTRATION_COLUMNS} FROM ${FROM}
        WHERE reg.event_id = $1 AND ($2::registration_status IS NULL OR reg.status = $2)
        ORDER BY reg.created_at, reg.registration_id`,
      [eventId, status],
      client
    );
    return this.#withMembers(rows, client);
  }

  // ---- checks used while registering (inside the transaction) ----------------------

  // Serializes registrations of one event so two people cannot take the last
  // seat at the same moment (SDS 4.4).
  async lockEvent(eventId, client) {
    await this.query('SELECT event_id FROM events WHERE event_id = $1 FOR UPDATE', [eventId], client);
  }

  async seatsOf(eventId, client = null) {
    const rows = await this.query(
      'SELECT entries_taken, people_taken, entries_left FROM v_event_seats WHERE event_id = $1',
      [eventId],
      client
    );
    const row = rows[0] ?? { entries_taken: 0, people_taken: 0, entries_left: 0 };
    return { entriesTaken: row.entries_taken, peopleTaken: row.people_taken, entriesLeft: row.entries_left };
  }

  // Map<userId, registrationId> of the given people already active in the event.
  async activeMembers(eventId, userIds, client = null) {
    const rows = await this.query(
      `SELECT user_id, registration_id FROM registration_members
        WHERE event_id = $1 AND is_active AND user_id = ANY($2::int[])`,
      [eventId, userIds],
      client
    );
    return new Map(rows.map((r) => [r.user_id, r.registration_id]));
  }

  async teamNameTaken(eventId, name, client = null) {
    const rows = await this.query(
      'SELECT 1 FROM teams WHERE event_id = $1 AND is_active AND lower(name) = lower($2)',
      [eventId, name.trim()],
      client
    );
    return rows.length > 0;
  }

  // Other events whose rounds overlap this event's rounds and in which one of
  // these people has a CONFIRMED registration (FR-REG-09).
  async confirmedOverlaps(eventId, userIds, client = null) {
    return this.query(
      `SELECT DISTINCT ON (m.user_id, other.event_id)
              m.user_id, u.full_name, other.event_id, other.title, theirs.starts_at, theirs.ends_at
         FROM registration_members m
         JOIN registrations reg ON reg.registration_id = m.registration_id AND reg.status = 'confirmed'
         JOIN events other      ON other.event_id = reg.event_id AND other.event_id <> $1
         JOIN event_rounds theirs ON theirs.event_id = other.event_id AND theirs.is_active
         JOIN event_rounds ours   ON ours.event_id = $1 AND ours.is_active
                                 AND tstzrange(ours.starts_at, ours.ends_at, '[)') && tstzrange(theirs.starts_at, theirs.ends_at, '[)')
         JOIN users u ON u.user_id = m.user_id
        WHERE m.user_id = ANY($2::int[])
        ORDER BY m.user_id, other.event_id, theirs.starts_at`,
      [eventId, userIds],
      client
    );
  }

  // ---- writing ----------------------------------------------------------------------

  // Stores a new entry: the team (if any), the registration and every member.
  async create(registration, { status, holdExpiresAt }, client) {
    let teamId = null;
    if (registration.kind() === 'team') {
      const rows = await this.query(
        'INSERT INTO teams (event_id, name, leader_id) VALUES ($1, $2, $3) RETURNING team_id',
        [registration.eventId, registration.team.name, registration.ownerId()],
        client
      );
      teamId = rows[0].team_id;
    }
    const rows = await this.query(
      `INSERT INTO registrations (event_id, user_id, team_id, status, seat_count, hold_expires_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING registration_id`,
      [registration.eventId, teamId ? null : registration.ownerId(), teamId, status, registration.seatCount(), holdExpiresAt],
      client
    );
    const registrationId = rows[0].registration_id;
    for (const member of registration.members()) {
      await this.query(
        `INSERT INTO registration_members (registration_id, event_id, user_id, is_leader) VALUES ($1, $2, $3, $4)`,
        [registrationId, registration.eventId, member.id, member.id === registration.ownerId()],
        client
      );
    }
    return registrationId;
  }

  // Holds the registration row until the transaction ends (payment submit / verify
  // must not race a cancel or the expiry job).
  async lock(registrationId, client) {
    await this.query('SELECT registration_id FROM registrations WHERE registration_id = $1 FOR UPDATE', [registrationId], client);
  }

  // BR-10: confirmed only by a verified payment (or a free event).
  async confirm(registrationId, client = null) {
    await this.query(
      `UPDATE registrations SET status = 'confirmed', hold_expires_at = NULL
        WHERE registration_id = $1 AND status = 'pending_payment'`,
      [registrationId],
      client
    );
  }

  // The trigger trg_registration_active_sync frees members and team name.
  async cancel(registrationId, client = null) {
    await this.query(
      `UPDATE registrations SET status = 'cancelled', cancelled_at = now(), hold_expires_at = NULL
        WHERE registration_id = $1`,
      [registrationId],
      client
    );
  }

  // A cancelled event cancels every active registration in it.
  async cancelAllForEvent(eventId, client = null) {
    const rows = await this.query(
      `UPDATE registrations SET status = 'cancelled', cancelled_at = now(), hold_expires_at = NULL
        WHERE event_id = $1 AND status IN ('pending_payment', 'confirmed')
        RETURNING registration_id`,
      [eventId],
      client
    );
    return rows.length;
  }

  // FR-REG-06 (fn_expire_holds_list in 070_notifications.sql): returns which
  // registrations expired so their members can be told (Module 7).
  async expireHolds(client = null) {
    const rows = await this.query('SELECT registration_id, event_id, event_title AS title FROM fn_expire_holds_list()', [], client);
    const byEvent = new Map();
    for (const r of rows) {
      if (!byEvent.has(r.event_id)) byEvent.set(r.event_id, { eventId: r.event_id, eventTitle: r.title, expired: 0, registrationIds: [] });
      const entry = byEvent.get(r.event_id);
      entry.expired += 1;
      entry.registrationIds.push(r.registration_id);
    }
    return [...byEvent.values()];
  }

  // ---- helpers ----------------------------------------------------------------------

  async #withMembers(rows, client) {
    if (!rows.length) return [];
    const memberRows = await this.query(
      `SELECT m.registration_id, u.user_id, u.full_name, u.email, u.university, m.is_leader
         FROM registration_members m JOIN users u ON u.user_id = m.user_id
        WHERE m.registration_id = ANY($1::int[])
        ORDER BY m.is_leader DESC, u.full_name`,
      [rows.map((r) => r.registration_id)],
      client
    );
    const byRegistration = new Map();
    for (const m of memberRows) {
      if (!byRegistration.has(m.registration_id)) byRegistration.set(m.registration_id, []);
      byRegistration.get(m.registration_id).push({
        id: m.user_id,
        fullName: m.full_name,
        email: m.email,
        university: m.university,
        isLeader: m.is_leader,
      });
    }
    return rows.map((row) => RegistrationFactory.fromRow(row, byRegistration.get(row.registration_id) ?? []));
  }
}

module.exports = RegistrationRepository;
