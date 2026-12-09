// Hostel rooms, prices, stay requests and allocations (SRS 3.9). Only SQL
// lives here; the rules are in the accommodation models, AccommodationAllocator
// and AccommodationService. Dates travel as 'YYYY-MM-DD' text.
const BaseRepository = require('./BaseRepository');
const Room = require('../models/accommodation/Room');
const AccommodationRequest = require('../models/accommodation/AccommodationRequest');

const REQUEST_SELECT = `SELECT q.request_id, q.room_type, to_char(q.check_in, 'YYYY-MM-DD') AS check_in,
       to_char(q.check_out, 'YYYY-MM-DD') AS check_out, q.price_per_night, q.status, q.created_at,
       u.user_id, u.full_name, u.gender, u.university,
       a.allocation_id, a.allocated_by, a.checked_in_at, a.checked_out_at, r.room_id, r.name AS room_name
  FROM accommodation_requests q
  JOIN users u ON u.user_id = q.participant_id
  LEFT JOIN room_allocations a ON a.request_id = q.request_id
  LEFT JOIN rooms r ON r.room_id = a.room_id`;

// The events a participant is confirmed in (optionally only one organizer's).
const CONFIRMED_EVENTS = `SELECT e.event_id, e.title, e.organizer_id, e.starts_at, e.ends_at
  FROM registration_members m
  JOIN registrations rg ON rg.registration_id = m.registration_id
  JOIN events e ON e.event_id = rg.event_id
 WHERE m.user_id = $1 AND m.is_active AND rg.status = 'confirmed' AND e.status <> 'cancelled'`;

class AccommodationRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'accommodation_requests', idColumn: 'request_id' });
  }

  mapRow(row) {
    return new AccommodationRequest({
      id: row.request_id,
      participant: { id: row.user_id, name: row.full_name, gender: row.gender, university: row.university },
      roomType: row.room_type,
      checkIn: row.check_in,
      checkOut: row.check_out,
      pricePerNight: row.price_per_night,
      status: row.status,
      createdAt: row.created_at,
      allocation: row.allocation_id
        ? { id: row.allocation_id, room: { id: row.room_id, name: row.room_name }, automatic: row.allocated_by === null, checkedInAt: row.checked_in_at, checkedOutAt: row.checked_out_at }
        : null,
    });
  }

  // ---- hostel settings and prices ------------------------------------------------

  async settings(client = null) {
    const rows = await this.query("SELECT payment_details, to_char(checkout_time, 'HH24:MI') AS checkout_time FROM hostel_settings WHERE settings_id = 1", [], client);
    return { paymentDetails: rows[0]?.payment_details ?? '', checkoutTime: rows[0]?.checkout_time ?? '12:00' };
  }

  async updateSettings({ paymentDetails }, client = null) {
    await this.query('UPDATE hostel_settings SET payment_details = $1 WHERE settings_id = 1', [paymentDetails], client);
  }

  /** FR-ACC-02: { single, double, dormitory } → price of one night. */
  async prices(client = null) {
    const rows = await this.query('SELECT room_type, price_per_night FROM room_type_prices ORDER BY room_type', [], client);
    return Object.fromEntries(rows.map((r) => [r.room_type, Number(r.price_per_night)]));
  }

  async updatePrices(prices, client = null) {
    for (const [type, price] of Object.entries(prices)) {
      await this.query('UPDATE room_type_prices SET price_per_night = $1 WHERE room_type = $2', [price, type], client);
    }
  }

  // ---- rooms ---------------------------------------------------------------------------

  /** Every room, with how many guests it holds on `night` (default none loaded). */
  async rooms({ night = null, includeClosed = true } = {}, client = null) {
    const rows = await this.query(
      `SELECT r.*, CASE WHEN $1::date IS NULL THEN 0 ELSE fn_room_guests_on(r.room_id, $1::date) END AS taken
         FROM rooms r WHERE ($2 OR r.is_active) ORDER BY r.name`,
      [night, includeClosed],
      client
    );
    return rows.map((row) => AccommodationRepository.#room(row, night ? new Map([[night, row.taken]]) : new Map()));
  }

  async findRoom(roomId, client = null) {
    const rows = await this.query('SELECT * FROM rooms WHERE room_id = $1', [roomId], client);
    return rows.length ? AccommodationRepository.#room(rows[0]) : null;
  }

  async createRoom({ name, type, capacity, gender }, client = null) {
    const rows = await this.query('INSERT INTO rooms (name, room_type, capacity, gender) VALUES ($1, $2, $3, $4) RETURNING room_id', [name.trim(), type, capacity, gender], client);
    return rows[0].room_id;
  }

  async updateRoom(roomId, { name, capacity, isActive }, client = null) {
    await this.query('UPDATE rooms SET name = $1, capacity = $2, is_active = $3 WHERE room_id = $4', [name.trim(), capacity, isActive, roomId], client);
  }

  /**
   * FR-ACC-03: the open rooms of one type and gender, locked (so two
   * allocations queue), each with its guests on every night of the stay.
   */
  async roomsForStay({ type, gender, nights }, client) {
    const rooms = await this.query(
      'SELECT * FROM rooms WHERE room_type = $1 AND gender = $2 AND is_active ORDER BY room_id FOR UPDATE',
      [type, gender],
      client
    );
    if (!rooms.length || !nights.length) return rooms.map((row) => AccommodationRepository.#room(row));
    const taken = await this.query(
      `SELECT r.room_id, to_char(n.night, 'YYYY-MM-DD') AS night, fn_room_guests_on(r.room_id, n.night::date) AS guests
         FROM unnest($1::int[]) AS r(room_id) CROSS JOIN unnest($2::date[]) AS n(night)`,
      [rooms.map((r) => r.room_id), nights],
      client
    );
    return rooms.map((row) => {
      const map = new Map(taken.filter((t) => t.room_id === row.room_id).map((t) => [t.night, t.guests]));
      return AccommodationRepository.#room(row, map);
    });
  }

  // ---- stays ----------------------------------------------------------------------------

  /** FR-ACC-01: the confirmed events and the dates a stay must fall in. */
  async stayWindow(userId, client = null) {
    const [win] = await this.query(
      `SELECT to_char(earliest_check_in, 'YYYY-MM-DD') AS earliest, to_char(latest_check_out, 'YYYY-MM-DD') AS latest FROM fn_stay_window($1)`,
      [userId],
      client
    );
    const events = await this.query(`${CONFIRMED_EVENTS} ORDER BY e.starts_at`, [userId], client);
    return {
      earliestCheckIn: win?.earliest ?? null,
      latestCheckOut: win?.latest ?? null,
      events: events.map((e) => ({ id: e.event_id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at })),
    };
  }

  /** The nightly price is copied from today's price list (the request keeps it). */
  async createRequest({ participantId, roomType, checkIn, checkOut }, client = null) {
    const rows = await this.query(
      `INSERT INTO accommodation_requests (participant_id, room_type, check_in, check_out, price_per_night)
       SELECT $1, $2, $3, $4, price_per_night FROM room_type_prices WHERE room_type = $2
       RETURNING request_id`,
      [participantId, roomType, checkIn, checkOut],
      client
    );
    return rows[0].request_id;
  }

  async findRequest(requestId, client = null) {
    const rows = await this.query(`${REQUEST_SELECT} WHERE q.request_id = $1`, [requestId], client);
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  async lockRequest(requestId, client) {
    await this.query('SELECT 1 FROM accommodation_requests WHERE request_id = $1 FOR UPDATE', [requestId], client);
  }

  /** The participant's active request, else their latest one. */
  async currentRequestOf(userId, client = null) {
    const rows = await this.query(
      `${REQUEST_SELECT} WHERE q.participant_id = $1
        ORDER BY (q.status IN ('pending_payment', 'waitlisted', 'allocated', 'checked_in')) DESC, q.created_at DESC LIMIT 1`,
      [userId],
      client
    );
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  /**
   * Requests for the Admin, or (organizerId) the guests confirmed in that
   * organizer's events, each with the titles of those events.
   */
  async listRequests({ status = null, organizerId = null, roomType = null } = {}, client = null) {
    const rows = await this.query(
      `${REQUEST_SELECT.replace('SELECT q.request_id', `SELECT (SELECT array_agg(c.title ORDER BY c.starts_at) FROM (${CONFIRMED_EVENTS.replace('$1', 'q.participant_id')}) c
                WHERE $2::int IS NULL OR c.organizer_id = $2) AS event_titles, q.request_id`)}
        WHERE ($1::accommodation_status IS NULL OR q.status = $1)
          AND ($3::room_type IS NULL OR q.room_type = $3)
          AND ($2::int IS NULL OR EXISTS (SELECT 1 FROM (${CONFIRMED_EVENTS.replace('$1', 'q.participant_id')}) c WHERE c.organizer_id = $2))
        ORDER BY q.check_in, q.created_at`,
      [status, organizerId, roomType],
      client
    );
    return rows.map((row) => ({ request: this.mapRow(row), events: row.event_titles ?? [] }));
  }

  /** Is this participant confirmed in an event of this organizer? */
  async isGuestOf(userId, organizerId, client = null) {
    const rows = await this.query(`SELECT 1 FROM (${CONFIRMED_EVENTS}) c WHERE c.organizer_id = $2 LIMIT 1`, [userId, organizerId], client);
    return rows.length > 0;
  }

  /** Wait-listed requests of one type and gender, oldest first. */
  async waitlisted({ type, gender }, client = null) {
    const rows = await this.query(
      `SELECT q.request_id FROM accommodation_requests q JOIN users u ON u.user_id = q.participant_id
        WHERE q.status = 'waitlisted' AND q.room_type = $1 AND u.gender = $2 ORDER BY q.updated_at, q.request_id`,
      [type, gender],
      client
    );
    return rows.map((r) => r.request_id);
  }

  async setStatus(requestId, status, client = null) {
    await this.query('UPDATE accommodation_requests SET status = $1 WHERE request_id = $2', [status, requestId], client);
  }

  async cancel(requestId, client = null) {
    await this.query("UPDATE accommodation_requests SET status = 'cancelled', cancelled_at = now() WHERE request_id = $1", [requestId], client);
  }

  /** Puts the guest in a room (or moves them); trg_room_capacity checks it. byUserId null = automatic. */
  async allocate(requestId, roomId, byUserId, client = null) {
    await this.query(
      `INSERT INTO room_allocations (request_id, room_id, allocated_by) VALUES ($1, $2, $3)
       ON CONFLICT (request_id) DO UPDATE SET room_id = EXCLUDED.room_id, allocated_by = EXCLUDED.allocated_by, allocated_at = now()`,
      [requestId, roomId, byUserId],
      client
    );
    await this.setStatus(requestId, 'allocated', client);
  }

  async checkIn(requestId, byUserId, client = null) {
    await this.query('UPDATE room_allocations SET checked_in_at = now(), checked_in_by = $2 WHERE request_id = $1', [requestId, byUserId], client);
    await this.setStatus(requestId, 'checked_in', client);
  }

  /** FR-ACC-05 via sp_check_out_room: the place is free again. */
  async checkOut(allocationId, byUserId, client = null) {
    await this.query('CALL sp_check_out_room($1, $2)', [allocationId, byUserId], client);
  }

  static #room(row, taken = new Map()) {
    return new Room({ id: row.room_id, name: row.name, type: row.room_type, capacity: row.capacity, gender: row.gender, isActive: row.is_active, taken });
  }
}

module.exports = AccommodationRepository;
