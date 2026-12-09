// Database guarantees for registrations (030_registrations.sql): the second
// line of defence behind RegistrationService (SDS 4.4).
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

async function newUser(role = 'participant') {
  const extra = role === 'participant' ? ['male', 'Bahria University', '0300-1234567'] : [null, null, null];
  const { rows } = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, gender, university, phone)
     VALUES ('Db Person', $1, 'x', $2, $3, $4, $5) RETURNING user_id`,
    [`${unique('db.reg')}@test.pk`, role, ...extra]
  );
  return rows[0].user_id;
}

let eventId;

beforeAll(async () => {
  const organizerId = await newUser('organizer');
  const { rows } = await pool.query(
    `INSERT INTO events (organizer_id, title, category, event_type, min_team_size, max_team_size, max_entries, starts_at, ends_at)
     VALUES ($1, 'Db Registration Event', 'tech', 'team', 2, 4, 3, '2031-06-01T09:00+05:00', '2031-06-01T17:00+05:00')
     RETURNING event_id`,
    [organizerId]
  );
  eventId = rows[0].event_id;
});

// An individual-style registration row with its one member.
async function registration(userId, status = 'pending_payment') {
  const { rows } = await pool.query(
    `INSERT INTO registrations (event_id, user_id, status, seat_count, hold_expires_at)
     VALUES ($1, $2, $3, 1, now() + interval '1 day') RETURNING registration_id`,
    [eventId, userId, status]
  );
  const id = rows[0].registration_id;
  await pool.query('INSERT INTO registration_members (registration_id, event_id, user_id, is_leader) VALUES ($1, $2, $3, TRUE)', [
    id,
    eventId,
    userId,
  ]);
  return id;
}

describe('registrations', () => {
  test('a person has at most one active registration per event (BR-06)', async () => {
    const userId = await newUser();
    await registration(userId);
    const err = await errorFrom(
      `WITH r AS (INSERT INTO registrations (event_id, user_id, seat_count, hold_expires_at)
                  VALUES ($1, $2, 1, now() + interval '1 day') RETURNING registration_id)
       INSERT INTO registration_members (registration_id, event_id, user_id) SELECT registration_id, $1, $2 FROM r`,
      [eventId, userId]
    );
    expect(err).toMatchObject({ code: '23505', constraint: 'registration_members_one_active' });
  });

  test('cancelling frees the member and the team name (trigger)', async () => {
    const leader = await newUser();
    const name = unique('Team');
    const team = await pool.query('INSERT INTO teams (event_id, name, leader_id) VALUES ($1, $2, $3) RETURNING team_id', [eventId, name, leader]);
    const teamId = team.rows[0].team_id;
    const reg = await pool.query(
      `INSERT INTO registrations (event_id, team_id, seat_count, hold_expires_at) VALUES ($1, $2, 2, now() + interval '1 day') RETURNING registration_id`,
      [eventId, teamId]
    );
    const regId = reg.rows[0].registration_id;
    await pool.query('INSERT INTO registration_members (registration_id, event_id, user_id, is_leader) VALUES ($1, $2, $3, TRUE)', [regId, eventId, leader]);

    expect(await errorFrom('INSERT INTO teams (event_id, name, leader_id) VALUES ($1, upper($2), $3)', [eventId, name, leader])).toMatchObject({
      code: '23505',
      constraint: 'teams_event_name_key',
    });

    await pool.query(`UPDATE registrations SET status = 'cancelled', hold_expires_at = NULL WHERE registration_id = $1`, [regId]);
    const member = await pool.query('SELECT is_active FROM registration_members WHERE registration_id = $1', [regId]);
    const teamRow = await pool.query('SELECT is_active FROM teams WHERE team_id = $1', [teamId]);
    expect(member.rows[0].is_active).toBe(false);
    expect(teamRow.rows[0].is_active).toBe(false);
    expect(await errorFrom('INSERT INTO teams (event_id, name, leader_id) VALUES ($1, $2, $3)', [eventId, name, leader])).toBeNull();
    expect(await registration(leader)).toEqual(expect.any(Number)); // the leader may register again
  });

  test('exactly one of user / team, a positive seat count, a hold while pending', async () => {
    const userId = await newUser();
    expect(await errorFrom('INSERT INTO registrations (event_id, seat_count, hold_expires_at) VALUES ($1, 1, now())', [eventId])).toMatchObject({
      constraint: 'registrations_one_owner',
    });
    expect(
      await errorFrom('INSERT INTO registrations (event_id, user_id, seat_count, hold_expires_at) VALUES ($1, $2, 0, now())', [eventId, userId])
    ).toMatchObject({ constraint: 'registrations_seat_count' });
    expect(await errorFrom('INSERT INTO registrations (event_id, user_id, seat_count) VALUES ($1, $2, 1)', [eventId, userId])).toMatchObject({
      constraint: 'registrations_hold_set',
    });
  });

  test('v_event_seats counts pending and confirmed only; fn_expire_holds expires ended holds', async () => {
    const seats = async () => (await pool.query('SELECT entries_taken, entries_left FROM v_event_seats WHERE event_id = $1', [eventId])).rows[0];
    const before = await seats();
    const pending = await registration(await newUser());
    await registration(await newUser(), 'confirmed');
    expect((await seats()).entries_taken).toBe(before.entries_taken + 2);

    await pool.query(`UPDATE registrations SET hold_expires_at = now() - interval '1 second' WHERE registration_id = $1`, [pending]);
    const { rows } = await pool.query('SELECT event_id, expired_count FROM fn_expire_holds()');
    expect(rows).toEqual(expect.arrayContaining([{ event_id: eventId, expired_count: 1 }]));
    const status = await pool.query('SELECT status FROM registrations WHERE registration_id = $1', [pending]);
    expect(status.rows[0].status).toBe('expired');
    expect((await seats()).entries_taken).toBe(before.entries_taken + 1);
  });
});

