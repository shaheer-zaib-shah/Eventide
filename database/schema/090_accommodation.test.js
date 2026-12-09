// Database guarantees for accommodation and venue use (090_accommodation.sql):
// the second line of defence behind AccommodationService (SDS 4.4).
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
let month = 0;

async function newUser(role = 'participant', gender = 'female') {
  const extra = role === 'participant' ? [gender, 'Bahria University', '0300-1234567'] : [null, null, null];
  const { rows } = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, gender, university, phone)
     VALUES ('Db Guest', $1, 'x', $2, $3, $4, $5) RETURNING user_id`,
    [`${unique('db.acc')}@test.pk`, role, ...extra]
  );
  return rows[0].user_id;
}

// An event on the 20th and 21st of its own month (so tests never share rooms' nights).
async function newEvent() {
  month += 1;
  const m = `2035-${String(month).padStart(2, '0')}`;
  const { rows } = await pool.query(
    `INSERT INTO events (organizer_id, title, category, event_type, max_entries, fee, starts_at, ends_at, status)
     VALUES ($1, 'Db Stay Event', 'tech', 'individual', 50, 0, $2, $3, 'published') RETURNING event_id`,
    [organizerId, `${m}-20T09:00+05:00`, `${m}-21T17:00+05:00`]
  );
  return { eventId: rows[0].event_id, day: (d) => `${m}-${String(d).padStart(2, '0')}` };
}

async function confirmIn(userId, eventId, status = 'confirmed') {
  const { rows } = await pool.query(
    `INSERT INTO registrations (event_id, user_id, status, seat_count, hold_expires_at)
     VALUES ($1, $2, $3::registration_status, 1, CASE WHEN $3::text = 'pending_payment' THEN now() + interval '1 day' END) RETURNING registration_id`,
    [eventId, userId, status]
  );
  await pool.query('INSERT INTO registration_members (registration_id, event_id, user_id, is_leader) VALUES ($1, $2, $3, TRUE)', [rows[0].registration_id, eventId, userId]);
}

const request = (userId, type, checkIn, checkOut, price = 1200) =>
  pool.query(
    `INSERT INTO accommodation_requests (participant_id, room_type, check_in, check_out, price_per_night)
     VALUES ($1, $2, $3, $4, $5) RETURNING request_id, nights, amount`,
    [userId, type, checkIn, checkOut, price]
  );

async function guest(gender, ev, type = 'double', from = 19, to = 22) {
  const userId = await newUser('participant', gender);
  await confirmIn(userId, ev.eventId);
  const { rows } = await request(userId, type, ev.day(from), ev.day(to));
  await pool.query("UPDATE accommodation_requests SET status = 'allocated' WHERE request_id = $1", [rows[0].request_id]);
  return { userId, requestId: rows[0].request_id };
}

async function newRoom(type = 'double', gender = 'female', capacity = 2) {
  const { rows } = await pool.query('INSERT INTO rooms (name, room_type, capacity, gender) VALUES ($1, $2, $3, $4) RETURNING room_id', [unique('R').slice(-20), type, capacity, gender]);
  return rows[0].room_id;
}

const allocate = (requestId, roomId) => pool.query('INSERT INTO room_allocations (request_id, room_id) VALUES ($1, $2) RETURNING allocation_id', [requestId, roomId]);

beforeAll(async () => {
  organizerId = await newUser('organizer');
});

describe('rooms and prices', () => {
  test('the three nightly prices are seeded', async () => {
    const { rows } = await pool.query('SELECT room_type::text, price_per_night::float AS price FROM room_type_prices p ORDER BY p.room_type');
    expect(rows).toEqual([
      { room_type: 'single', price: 2000 },
      { room_type: 'double', price: 1200 },
      { room_type: 'dormitory', price: 600 },
    ]);
  });

  test('a room holds what its type allows (rooms_capacity_fits_type)', async () => {
    const err = await errorFrom("INSERT INTO rooms (name, room_type, capacity, gender) VALUES ('Z-1', 'double', 3, 'male')");
    expect(err.constraint).toBe('rooms_capacity_fits_type');
  });
});

describe('accommodation_requests (FR-ACC-01, FR-ACC-02)', () => {
  test('nights and amount are worked out by the database', async () => {
    const ev = await newEvent();
    const userId = await newUser();
    await confirmIn(userId, ev.eventId);
    const { rows } = await request(userId, 'double', ev.day(20), ev.day(22), 1200);
    expect(rows[0].nights).toBe(2);
    expect(Number(rows[0].amount)).toBe(2400);
  });

  test('without a confirmed registration the request is refused', async () => {
    const ev = await newEvent();
    const userId = await newUser();
    await confirmIn(userId, ev.eventId, 'pending_payment');
    const err = await errorFrom(
      `INSERT INTO accommodation_requests (participant_id, room_type, check_in, check_out, price_per_night) VALUES ($1, 'single', $2, $3, 2000)`,
      [userId, ev.day(20), ev.day(21)]
    );
    expect(err.constraint).toBe('accommodation_requests_needs_confirmed');
  });

  test('stay dates run from the day before the first event to the day after the last', async () => {
    const ev = await newEvent(); // 20th and 21st
    const userId = await newUser();
    await confirmIn(userId, ev.eventId);
    for (const [from, to] of [[18, 21], [19, 23]]) {
      const err = await errorFrom(
        `INSERT INTO accommodation_requests (participant_id, room_type, check_in, check_out, price_per_night) VALUES ($1, 'single', $2, $3, 2000)`,
        [userId, ev.day(from), ev.day(to)]
      );
      expect(err.constraint).toBe('accommodation_requests_dates_window');
    }
    const { rows } = await request(userId, 'single', ev.day(19), ev.day(22));
    expect(rows[0].nights).toBe(3);
  });

  test('one active request per participant; a cancelled one does not count', async () => {
    const ev = await newEvent();
    const userId = await newUser();
    await confirmIn(userId, ev.eventId);
    const { rows } = await request(userId, 'single', ev.day(20), ev.day(21));
    const err = await errorFrom(
      `INSERT INTO accommodation_requests (participant_id, room_type, check_in, check_out, price_per_night) VALUES ($1, 'double', $2, $3, 1200)`,
      [userId, ev.day(20), ev.day(21)]
    );
    expect(err.constraint).toBe('accommodation_requests_one_active');
    await pool.query("UPDATE accommodation_requests SET status = 'cancelled', cancelled_at = now() WHERE request_id = $1", [rows[0].request_id]);
    await expect(request(userId, 'double', ev.day(20), ev.day(21))).resolves.toBeTruthy();
  });
});

describe('room_allocations (FR-ACC-03..05, trg_room_capacity)', () => {
  test('a Double never holds a third guest on any night', async () => {
    const ev = await newEvent();
    const roomId = await newRoom('double', 'female', 2);
    await allocate((await guest('female', ev, 'double', 19, 21)).requestId, roomId);
    await allocate((await guest('female', ev, 'double', 20, 22)).requestId, roomId);
    const third = await guest('female', ev, 'double', 20, 21); // the 20th is taken by both
    const err = await errorFrom('INSERT INTO room_allocations (request_id, room_id) VALUES ($1, $2)', [third.requestId, roomId]);
    expect(err.constraint).toBe('room_allocations_capacity');
  });

  test('nights that do not overlap share the place', async () => {
    const ev = await newEvent();
    const roomId = await newRoom('single', 'male', 1);
    await allocate((await guest('male', ev, 'single', 19, 20)).requestId, roomId);
    await expect(allocate((await guest('male', ev, 'single', 20, 22)).requestId, roomId)).resolves.toBeTruthy();
  });

  test('the room must be for the guest\'s gender and of the requested type', async () => {
    const ev = await newEvent();
    const g = await guest('female', ev, 'double');
    let err = await errorFrom('INSERT INTO room_allocations (request_id, room_id) VALUES ($1, $2)', [g.requestId, await newRoom('double', 'male', 2)]);
    expect(err.constraint).toBe('room_allocations_gender');
    err = await errorFrom('INSERT INTO room_allocations (request_id, room_id) VALUES ($1, $2)', [g.requestId, await newRoom('dormitory', 'female', 4)]);
    expect(err.constraint).toBe('room_allocations_type');
  });

  test('check-out (sp_check_out_room) frees the place', async () => {
    const ev = await newEvent();
    const roomId = await newRoom('single', 'female', 1);
    const first = await guest('female', ev, 'single');
    const { rows } = await allocate(first.requestId, roomId);
    const second = await guest('female', ev, 'single');
    expect((await errorFrom('INSERT INTO room_allocations (request_id, room_id) VALUES ($1, $2)', [second.requestId, roomId])).constraint).toBe('room_allocations_capacity');

    // Not checked in yet: cannot check out.
    expect((await errorFrom('CALL sp_check_out_room($1, $2)', [rows[0].allocation_id, organizerId])).constraint).toBe('room_allocations_out_after_in');
    await pool.query('UPDATE room_allocations SET checked_in_at = now(), checked_in_by = $2 WHERE allocation_id = $1', [rows[0].allocation_id, organizerId]);
    await pool.query("UPDATE accommodation_requests SET status = 'checked_in' WHERE request_id = $1", [first.requestId]);
    await pool.query('CALL sp_check_out_room($1, $2)', [rows[0].allocation_id, organizerId]);

    const status = await pool.query('SELECT status FROM accommodation_requests WHERE request_id = $1', [first.requestId]);
    expect(status.rows[0].status).toBe('checked_out');
    await expect(allocate(second.requestId, roomId)).resolves.toBeTruthy();
  });
});

describe('accommodation payments', () => {
  test('a payment names exactly one item, matching its type', async () => {
    const ev = await newEvent();
    const g = await guest('female', ev);
    const err = await errorFrom(
      `INSERT INTO payments (payer_id, payment_type, accommodation_request_id, amount, method, transaction_ref) VALUES ($1, 'registration', $2, 1, 'jazzcash', $3)`,
      [g.userId, g.requestId, unique('ACC')]
    );
    expect(err.constraint).toBe('payments_item_matches_type');
  });

  test('cancelling a paid request turns its payment into REFUND_PENDING', async () => {
    const ev = await newEvent();
    const g = await guest('female', ev);
    const { rows } = await pool.query(
      `INSERT INTO payments (payer_id, payment_type, accommodation_request_id, amount, method, transaction_ref, status, reviewed_by, reviewed_at)
       VALUES ($1, 'accommodation', $2, 3600, 'jazzcash', $3, 'verified', $4, now()) RETURNING payment_id`,
      [g.userId, g.requestId, unique('ACC'), organizerId]
    );
    await pool.query("UPDATE accommodation_requests SET status = 'cancelled', cancelled_at = now() WHERE request_id = $1", [g.requestId]);
    const after = await pool.query('SELECT status FROM payments WHERE payment_id = $1', [rows[0].payment_id]);
    expect(after.rows[0].status).toBe('refund_pending');
  });
});

describe('v_venue_utilisation (FR-RPT-02)', () => {
  test('one 3-hour booking fills 25% of the 08:00-20:00 day', async () => {
    const ev = await newEvent();
    const venue = await pool.query("INSERT INTO venues (name, venue_type, capacity, location) VALUES ($1, 'lab', 30, 'Block T') RETURNING venue_id", [unique('Venue')]);
    const venueId = venue.rows[0].venue_id;
    await pool.query(
      `INSERT INTO event_rounds (event_id, venue_id, name, round_order, starts_at, ends_at) VALUES ($1, $2, 'Final', 1, $3, $4)`,
      [ev.eventId, venueId, `${ev.day(20)}T10:00+05:00`, `${ev.day(20)}T13:00+05:00`]
    );
    const { rows } = await pool.query('SELECT booked_minutes, utilisation_pct::float AS pct FROM v_venue_utilisation WHERE venue_id = $1', [venueId]);
    expect(rows).toEqual([{ booked_minutes: 180, pct: 25 }]);
  });

  test('only the part inside opening hours counts', async () => {
    const ev = await newEvent();
    const venue = await pool.query("INSERT INTO venues (name, venue_type, capacity, location) VALUES ($1, 'lab', 30, 'Block T') RETURNING venue_id", [unique('Venue')]);
    const venueId = venue.rows[0].venue_id;
    await pool.query(
      `INSERT INTO event_rounds (event_id, venue_id, name, round_order, starts_at, ends_at) VALUES ($1, $2, 'Night', 1, $3, $4)`,
      [ev.eventId, venueId, `${ev.day(20)}T18:00+05:00`, `${ev.day(20)}T23:00+05:00`]
    );
    const { rows } = await pool.query('SELECT booked_minutes FROM v_venue_utilisation WHERE venue_id = $1', [venueId]);
    expect(rows).toEqual([{ booked_minutes: 120 }]);
  });
});
