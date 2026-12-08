// Database guarantees for venues, events and rounds (020_events.sql): the
// second line of defence behind the services (SDS 4.4).
const pool = require('../../src/db/pool');
const DbErrorMapper = require('../../src/errors/DbErrorMapper');
const { ConflictError, RuleViolationError } = require('../../src/errors');

afterAll(() => pool.end());

let n = 0;
const unique = (prefix) => `${prefix} ${process.pid}-${Date.now()}-${(n += 1)}`;
const at = (time) => `2031-05-20T${time}:00+05:00`;

async function errorFrom(sql, params = []) {
  try {
    await pool.query(sql, params);
    return null;
  } catch (err) {
    return err;
  }
}

let organizerId;
let venueId;
let eventId;

beforeAll(async () => {
  const user = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role)
     VALUES ('Db Organizer', $1, 'x', 'organizer') RETURNING user_id`,
    [`db.org.${process.pid}.${Date.now()}@test.pk`]
  );
  organizerId = user.rows[0].user_id;
});

beforeEach(async () => {
  const venue = await pool.query(
    `INSERT INTO venues (name, venue_type, capacity, location) VALUES ($1, 'lab', 60, 'Block C') RETURNING venue_id`,
    [unique('Db Lab')]
  );
  venueId = venue.rows[0].venue_id;
  const event = await pool.query(
    `INSERT INTO events (organizer_id, title, category, event_type, max_entries, starts_at, ends_at)
     VALUES ($1, 'Db Event', 'tech', 'individual', 10, $2, $3) RETURNING event_id`,
    [organizerId, at('08:00'), at('18:00')]
  );
  eventId = event.rows[0].event_id;
});

const addRound = (order, from, to, venue = venueId) =>
  errorFrom(
    `INSERT INTO event_rounds (event_id, venue_id, name, round_order, starts_at, ends_at) VALUES ($1, $2, $3, $4, $5, $6)`,
    [eventId, venue, `Round ${order}`, order, at(from), at(to)]
  );

describe('seed', () => {
  test('starter venues are seeded', async () => {
    const { rows } = await pool.query(`SELECT name, capacity FROM venues WHERE name IN ('Lab 01', 'Main Auditorium') ORDER BY name`);
    expect(rows).toEqual([
      { name: 'Lab 01', capacity: 60 },
      { name: 'Main Auditorium', capacity: 400 },
    ]);
  });
});

describe('event_rounds_no_overlap (BR-01)', () => {
  test('overlapping rounds in one venue are refused -> 409', async () => {
    expect(await addRound(1, '09:00', '12:00')).toBeNull();
    const err = await addRound(2, '10:00', '13:00');
    expect(err.code).toBe('23P01');
    expect(err.constraint).toBe('event_rounds_no_overlap');
    const mapped = DbErrorMapper.map(err);
    expect(mapped).toBeInstanceOf(ConflictError);
    expect(mapped.message).toBe('This venue is already booked at that time.');
  });

  test('back-to-back rounds are allowed', async () => {
    expect(await addRound(1, '09:00', '12:00')).toBeNull();
    expect(await addRound(2, '12:00', '13:00')).toBeNull();
  });

  test('a released (inactive) round no longer blocks the venue', async () => {
    expect(await addRound(1, '09:00', '12:00')).toBeNull();
    await pool.query('UPDATE event_rounds SET is_active = FALSE WHERE event_id = $1', [eventId]);
    expect(await addRound(2, '10:00', '11:00')).toBeNull();
  });

  test('the same time in different venues is fine', async () => {
    const other = await pool.query(
      `INSERT INTO venues (name, venue_type, capacity, location) VALUES ($1, 'hall', 100, 'Block B') RETURNING venue_id`,
      [unique('Db Hall')]
    );
    expect(await addRound(1, '09:00', '12:00')).toBeNull();
    expect(await addRound(2, '09:00', '12:00', other.rows[0].venue_id)).toBeNull();
  });
});

describe('rounds and events checks', () => {
  test('a round outside its event window is refused by the trigger', async () => {
    const err = await addRound(1, '17:00', '19:00');
    expect(err.code).toBe('23514');
    expect(err.constraint).toBe('event_rounds_within_event');
    expect(DbErrorMapper.map(err)).toBeInstanceOf(RuleViolationError);
  });

  test('team sizes above 10 are refused', async () => {
    const err = await errorFrom(
      `INSERT INTO events (organizer_id, title, category, event_type, min_team_size, max_team_size, max_entries, starts_at, ends_at)
       VALUES ($1, 'Big teams', 'gaming', 'team', 2, 12, 5, $2, $3)`,
      [organizerId, at('08:00'), at('10:00')]
    );
    expect(err.constraint).toBe('events_team_sizes');
  });

  test('an individual event may not carry team sizes', async () => {
    const err = await errorFrom(
      `INSERT INTO events (organizer_id, title, category, event_type, min_team_size, max_team_size, max_entries, starts_at, ends_at)
       VALUES ($1, 'Solo', 'tech', 'individual', 2, 4, 5, $2, $3)`,
      [organizerId, at('08:00'), at('10:00')]
    );
    expect(err.constraint).toBe('events_team_sizes');
  });

  test('venue names are unique regardless of case', async () => {
    const name = unique('Case Hall');
    expect(await errorFrom(`INSERT INTO venues (name, venue_type, capacity, location) VALUES ($1, 'hall', 10, 'X')`, [name])).toBeNull();
    const err = await errorFrom(`INSERT INTO venues (name, venue_type, capacity, location) VALUES ($1, 'hall', 10, 'X')`, [
      name.toUpperCase(),
    ]);
    expect(DbErrorMapper.map(err).message).toBe('A venue with this name already exists.');
  });

  test('criteria names are unique within a round', async () => {
    await addRound(1, '09:00', '12:00');
    const { rows } = await pool.query('SELECT round_id FROM event_rounds WHERE event_id = $1', [eventId]);
    const insert = (name) =>
      errorFrom(`INSERT INTO round_criteria (round_id, name, max_marks, weight, position) VALUES ($1, $2, 10, 50, 1)`, [
        rows[0].round_id,
        name,
      ]);
    expect(await insert('Design')).toBeNull();
    expect((await insert('Design')).constraint).toBe('round_criteria_name_key');
  });
});
