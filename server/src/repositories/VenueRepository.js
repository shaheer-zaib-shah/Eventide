const BaseRepository = require('./BaseRepository');
const Venue = require('../models/events/Venue');

const VENUE_COLUMNS = 'venue_id, name, venue_type, capacity, location, facilities, is_archived';

// API field name -> column, for partial updates.
const EDITABLE = new Map([
  ['name', 'name'],
  ['type', 'venue_type'],
  ['capacity', 'capacity'],
  ['location', 'location'],
  ['facilities', 'facilities'],
]);

class VenueRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'venues', idColumn: 'venue_id' });
  }

  mapRow(row) {
    return Venue.fromRow(row);
  }

  async list({ includeArchived = false } = {}, client = null) {
    const rows = await this.query(
      `SELECT ${VENUE_COLUMNS} FROM venues WHERE $1 OR NOT is_archived ORDER BY lower(name)`,
      [includeArchived],
      client
    );
    return rows.map((row) => this.mapRow(row));
  }

  async create(data, client = null) {
    const rows = await this.query(
      `INSERT INTO venues (name, venue_type, capacity, location, facilities)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${VENUE_COLUMNS}`,
      [data.name, data.type, data.capacity, data.location, data.facilities ?? []],
      client
    );
    return this.mapRow(rows[0]);
  }

  async update(venueId, changes, client = null) {
    const sets = [];
    const params = [];
    for (const [field, column] of EDITABLE) {
      if (changes[field] === undefined) continue;
      params.push(changes[field]);
      sets.push(`${column} = $${params.length}`);
    }
    if (!sets.length) return this.findById(venueId, client);
    params.push(venueId);
    const rows = await this.query(
      `UPDATE venues SET ${sets.join(', ')} WHERE venue_id = $${params.length} RETURNING ${VENUE_COLUMNS}`,
      params,
      client
    );
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  async delete(venueId, client = null) {
    await this.query('DELETE FROM venues WHERE venue_id = $1', [venueId], client);
  }

  async archive(venueId, client = null) {
    const rows = await this.query(
      `UPDATE venues SET is_archived = TRUE WHERE venue_id = $1 RETURNING ${VENUE_COLUMNS}`,
      [venueId],
      client
    );
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  // Counts of bookings (active rounds) in this venue: still to come, and all.
  async bookingCounts(venueId, client = null) {
    const rows = await this.query(
      `SELECT count(*) FILTER (WHERE is_active AND ends_at > now())::int AS future,
              count(*)::int AS total
         FROM event_rounds WHERE venue_id = $1`,
      [venueId],
      client
    );
    return rows[0];
  }

  // The event with the most seats booked in this venue from now on (FR-EV-04),
  // so a capacity cut can be refused with a clear reason.
  async largestFutureBooking(venueId, client = null) {
    const rows = await this.query(
      `SELECT e.title,
              CASE WHEN e.event_type = 'team' THEN e.max_entries * e.max_team_size ELSE e.max_entries END AS seats
         FROM event_rounds r JOIN events e ON e.event_id = r.event_id
        WHERE r.venue_id = $1 AND r.is_active AND r.ends_at > now()
        ORDER BY seats DESC LIMIT 1`,
      [venueId],
      client
    );
    return rows[0] ?? null;
  }

  // Active rounds in this venue near `slot` (a day either side), for the clash check.
  async bookingsNear(venueId, slot, client = null) {
    const rows = await this.query(
      `SELECT r.round_id, r.venue_id, r.name AS round_name, r.starts_at, r.ends_at, e.event_id, e.title AS event_title
         FROM event_rounds r JOIN events e ON e.event_id = r.event_id
        WHERE r.venue_id = $1 AND r.is_active
          AND r.ends_at > $2::timestamptz - interval '1 day'
          AND r.starts_at < $3::timestamptz + interval '1 day'
        ORDER BY r.starts_at`,
      [venueId, slot.start, slot.end],
      client
    );
    return rows;
  }

  // FR-EV-09 timeline: every active round touching `date` (a calendar day in
  // `timeZone`), grouped later by venue.
  async schedule(date, timeZone, client = null) {
    const venues = await this.list({}, client);
    const rounds = await this.query(
      `SELECT r.round_id, r.venue_id, r.name AS round_name, r.starts_at, r.ends_at,
              e.event_id, e.title AS event_title, e.status, e.organizer_id
         FROM event_rounds r JOIN events e ON e.event_id = r.event_id
        WHERE r.is_active
          AND tstzrange(r.starts_at, r.ends_at, '[)') &&
              tstzrange(($1::date)::timestamp AT TIME ZONE $2, ($1::date + 1)::timestamp AT TIME ZONE $2, '[)')
        ORDER BY r.starts_at`,
      [date, timeZone],
      client
    );
    return { venues, rounds };
  }
}

module.exports = VenueRepository;
