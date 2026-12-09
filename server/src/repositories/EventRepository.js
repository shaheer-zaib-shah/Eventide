const BaseRepository = require('./BaseRepository');
const Event = require('../models/events/Event');
const { EventRound, Criterion } = require('../models/events/EventRound');

const EVENT_COLUMNS = `e.event_id, e.organizer_id, u.full_name AS organizer_name, e.title, e.category,
  e.description, e.rules, e.event_type, e.min_team_size, e.max_team_size, e.max_entries, e.fee,
  e.prize_pool, e.payment_details, e.starts_at, e.ends_at, e.status, e.created_at,
  (SELECT min(r.starts_at) FROM event_rounds r WHERE r.event_id = e.event_id) AS first_round_at,
  (SELECT v.name FROM event_rounds r JOIN venues v ON v.venue_id = r.venue_id
    WHERE r.event_id = e.event_id ORDER BY r.round_order LIMIT 1) AS first_venue_name,
  (SELECT count(DISTINCT r.venue_id)::int FROM event_rounds r WHERE r.event_id = e.event_id) AS venue_count,
  (SELECT s.entries_taken FROM v_event_seats s WHERE s.event_id = e.event_id) AS entries_taken`;

const ROUND_COLUMNS = `r.round_id, r.event_id, r.venue_id, v.name AS venue_name, r.name, r.round_order,
  r.starts_at, r.ends_at, r.results_published`;

// API field name -> column, for partial event updates.
const EDITABLE = new Map([
  ['title', 'title'],
  ['category', 'category'],
  ['description', 'description'],
  ['rules', 'rules'],
  ['type', 'event_type'],
  ['minTeamSize', 'min_team_size'],
  ['maxTeamSize', 'max_team_size'],
  ['maxEntries', 'max_entries'],
  ['fee', 'fee'],
  ['prizePool', 'prize_pool'],
  ['paymentDetails', 'payment_details'],
  ['startsAt', 'starts_at'],
  ['endsAt', 'ends_at'],
]);

const ROUND_EDITABLE = new Map([
  ['name', 'name'],
  ['venueId', 'venue_id'],
  ['startsAt', 'starts_at'],
  ['endsAt', 'ends_at'],
]);

class EventRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'events', idColumn: 'event_id' });
  }

  // ---- events ------------------------------------------------------------------

  async create(data, client = null) {
    const rows = await this.query(
      `INSERT INTO events (organizer_id, title, category, description, rules, event_type, min_team_size,
                           max_team_size, max_entries, fee, prize_pool, starts_at, ends_at, payment_details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING event_id`,
      [
        data.organizerId,
        data.title,
        data.category,
        data.description ?? '',
        data.rules ?? '',
        data.type,
        data.type === 'team' ? data.minTeamSize : null,
        data.type === 'team' ? data.maxTeamSize : null,
        data.maxEntries,
        data.fee ?? 0,
        data.prizePool ?? 0,
        data.startsAt,
        data.endsAt,
        data.paymentDetails ?? '',
      ],
      client
    );
    return rows[0].event_id;
  }

  // Full event with organizer name, rounds, venue names and criteria.
  async findById(eventId, client = null) {
    const rows = await this.query(
      `SELECT ${EVENT_COLUMNS} FROM events e JOIN users u ON u.user_id = e.organizer_id WHERE e.event_id = $1`,
      [eventId],
      client
    );
    if (!rows.length) return null;
    const rounds = await this.roundsOf(eventId, client);
    return Event.fromRow(rows[0], rounds);
  }

  // FR-EV-07: public list — published and ongoing events, by category and title.
  async browse({ category = null, q = null, limit = 20, offset = 0 } = {}, client = null) {
    const where = `e.status IN ('published', 'ongoing')
      AND ($1::event_category IS NULL OR e.category = $1)
      AND ($2::text IS NULL OR e.title ILIKE '%' || $2 || '%')`;
    const params = [category, q ? q.replace(/[\\%_]/g, (c) => `\\${c}`) : null];
    const rows = await this.query(
      `SELECT ${EVENT_COLUMNS} FROM events e JOIN users u ON u.user_id = e.organizer_id
        WHERE ${where} ORDER BY e.starts_at, e.event_id LIMIT $3 OFFSET $4`,
      [...params, limit, offset],
      client
    );
    const count = await this.query(`SELECT count(*)::int AS total FROM events e WHERE ${where}`, params, client);
    return { events: rows.map((row) => Event.fromRow(row)), total: count[0].total };
  }

  // An organizer's own events (all statuses); organizerId = null lists everyone's (Admin).
  async listManaged(organizerId, client = null) {
    const rows = await this.query(
      `SELECT ${EVENT_COLUMNS} FROM events e JOIN users u ON u.user_id = e.organizer_id
        WHERE $1::int IS NULL OR e.organizer_id = $1
        ORDER BY e.starts_at DESC, e.event_id DESC`,
      [organizerId],
      client
    );
    return rows.map((row) => Event.fromRow(row));
  }

  async update(eventId, changes, client = null) {
    const sets = [];
    const params = [];
    for (const [field, column] of EDITABLE) {
      if (changes[field] === undefined) continue;
      params.push(changes[field]);
      sets.push(`${column} = $${params.length}`);
    }
    if (!sets.length) return;
    params.push(eventId);
    await this.query(`UPDATE events SET ${sets.join(', ')} WHERE event_id = $${params.length}`, params, client);
  }

  async setStatus(eventId, status, client = null) {
    await this.query('UPDATE events SET status = $1 WHERE event_id = $2', [status, eventId], client);
  }

  // A cancelled event gives its venue slots back (rounds stay for the record).
  async releaseRounds(eventId, client = null) {
    await this.query('UPDATE event_rounds SET is_active = FALSE WHERE event_id = $1', [eventId], client);
  }

  // ---- rounds --------------------------------------------------------------------

  async roundsOf(eventId, client = null) {
    const rows = await this.query(
      `SELECT ${ROUND_COLUMNS} FROM event_rounds r JOIN venues v ON v.venue_id = r.venue_id
        WHERE r.event_id = $1 ORDER BY r.round_order`,
      [eventId],
      client
    );
    if (!rows.length) return [];
    const criteriaRows = await this.query(
      `SELECT c.criterion_id, c.round_id, c.name, c.max_marks, c.weight
         FROM round_criteria c JOIN event_rounds r ON r.round_id = c.round_id
        WHERE r.event_id = $1 ORDER BY c.round_id, c.position`,
      [eventId],
      client
    );
    const byRound = new Map();
    for (const row of criteriaRows) {
      if (!byRound.has(row.round_id)) byRound.set(row.round_id, []);
      byRound.get(row.round_id).push(Criterion.fromRow(row));
    }
    return rows.map((row) => EventRound.fromRow(row, byRound.get(row.round_id) ?? []));
  }

  async createRound({ eventId, venueId, name, startsAt, endsAt }, client = null) {
    const rows = await this.query(
      `INSERT INTO event_rounds (event_id, venue_id, name, round_order, starts_at, ends_at)
       VALUES ($1, $2, $3,
               (SELECT COALESCE(max(round_order), 0) + 1 FROM event_rounds WHERE event_id = $1),
               $4, $5)
       RETURNING round_id`,
      [eventId, venueId, name, startsAt, endsAt],
      client
    );
    return rows[0].round_id;
  }

  async updateRound(roundId, changes, client = null) {
    const sets = [];
    const params = [];
    for (const [field, column] of ROUND_EDITABLE) {
      if (changes[field] === undefined) continue;
      params.push(changes[field]);
      sets.push(`${column} = $${params.length}`);
    }
    if (!sets.length) return;
    params.push(roundId);
    await this.query(`UPDATE event_rounds SET ${sets.join(', ')} WHERE round_id = $${params.length}`, params, client);
  }

  async deleteRound(roundId, client = null) {
    await this.query('DELETE FROM event_rounds WHERE round_id = $1', [roundId], client);
  }

  // Module 5: once a judge has saved marks, the round's criteria are fixed.
  async roundHasScores(roundId, client = null) {
    const rows = await this.query(
      'SELECT 1 FROM scores sc JOIN round_criteria c ON c.criterion_id = sc.criterion_id WHERE c.round_id = $1 LIMIT 1',
      [roundId],
      client
    );
    return rows.length > 0;
  }

  // Replaces all criteria of a round (weights already checked to total 100).
  async replaceCriteria(roundId, criteria, client = null) {
    await this.query('DELETE FROM round_criteria WHERE round_id = $1', [roundId], client);
    for (const [index, c] of criteria.entries()) {
      await this.query(
        `INSERT INTO round_criteria (round_id, name, max_marks, weight, position) VALUES ($1, $2, $3, $4, $5)`,
        [roundId, c.name, c.maxMarks, c.weight, index + 1],
        client
      );
    }
  }
}

module.exports = EventRepository;
