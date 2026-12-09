// Database guarantees for judging (050_judging.sql): the second line of
// defence behind ScoringService (SDS 4.4).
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
     VALUES ($1, $2, 'x', $3, $4, $5, $6) RETURNING user_id`,
    [`Db ${role}`, `${unique('db.jdg')}@test.pk`, role, ...extra]
  );
  return rows[0].user_id;
}

let eventId;
let roundId;
let otherRoundId;
let criteria; // [{ id, max }]

beforeAll(async () => {
  const organizerId = await newUser('organizer');
  const venue = await pool.query(`INSERT INTO venues (name, venue_type, capacity, location) VALUES ($1, 'lab', 100, 'Block A') RETURNING venue_id`, [unique('Db Judge Lab')]);
  const venueId = venue.rows[0].venue_id;
  const ev = await pool.query(
    `INSERT INTO events (organizer_id, title, category, event_type, max_entries, fee, starts_at, ends_at, status)
     VALUES ($1, 'Db Judging Event', 'tech', 'individual', 50, 0, '2032-03-01T09:00+05:00', '2032-03-01T18:00+05:00', 'ongoing')
     RETURNING event_id`,
    [organizerId]
  );
  eventId = ev.rows[0].event_id;
  const round = (order, start, end) =>
    pool.query(
      `INSERT INTO event_rounds (event_id, venue_id, name, round_order, starts_at, ends_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING round_id`,
      [eventId, venueId, `Round ${order}`, order, `2032-03-01T${start}+05:00`, `2032-03-01T${end}+05:00`]
    );
  roundId = (await round(1, '09:00', '12:00')).rows[0].round_id;
  otherRoundId = (await round(2, '13:00', '16:00')).rows[0].round_id;
  const c1 = await pool.query(`INSERT INTO round_criteria (round_id, name, max_marks, weight, position) VALUES ($1, 'Idea', 10, 60, 1) RETURNING criterion_id`, [roundId]);
  const c2 = await pool.query(`INSERT INTO round_criteria (round_id, name, max_marks, weight, position) VALUES ($1, 'Demo', 5, 40, 2) RETURNING criterion_id`, [roundId]);
  criteria = [{ id: c1.rows[0].criterion_id, max: 10 }, { id: c2.rows[0].criterion_id, max: 5 }];
});

async function entry(status = 'confirmed') {
  const userId = await newUser();
  const { rows } = await pool.query(
    `INSERT INTO registrations (event_id, user_id, status, seat_count, hold_expires_at)
     VALUES ($1, $2, $3::registration_status, 1, CASE WHEN $3::registration_status = 'pending_payment' THEN now() + interval '1 day' END) RETURNING registration_id`,
    [eventId, userId, status]
  );
  return rows[0].registration_id;
}

async function assignment(round = roundId) {
  const judgeId = await newUser('judge');
  const { rows } = await pool.query('INSERT INTO judge_assignments (round_id, judge_id) VALUES ($1, $2) RETURNING assignment_id', [round, judgeId]);
  return { assignmentId: rows[0].assignment_id, judgeId };
}

async function sheet(assignmentId, registrationId, marks) {
  const { rows } = await pool.query('INSERT INTO score_sheets (assignment_id, registration_id) VALUES ($1, $2) RETURNING sheet_id', [assignmentId, registrationId]);
  for (const [i, m] of marks.entries()) {
    await pool.query('INSERT INTO scores (sheet_id, criterion_id, marks) VALUES ($1, $2, $3)', [rows[0].sheet_id, criteria[i].id, m]);
  }
  return rows[0].sheet_id;
}

test('only Judge accounts can be assigned, and only once per round', async () => {
  const organizer = await newUser('organizer');
  expect((await errorFrom('INSERT INTO judge_assignments (round_id, judge_id) VALUES ($1, $2)', [roundId, organizer])).constraint).toBe('judge_assignments_is_judge');
  const { judgeId } = await assignment();
  expect((await errorFrom('INSERT INTO judge_assignments (round_id, judge_id) VALUES ($1, $2)', [roundId, judgeId])).constraint).toBe('judge_assignments_key');
});

test('marks above the maximum, below 0, or for another round are refused (trg_score_within_max)', async () => {
  const { assignmentId } = await assignment();
  const id = await sheet(assignmentId, await entry(), []);
  const add = (criterionId, marks) => errorFrom('INSERT INTO scores (sheet_id, criterion_id, marks) VALUES ($1, $2, $3)', [id, criterionId, marks]);
  expect((await add(criteria[0].id, 12)).constraint).toBe('scores_within_max');
  expect((await add(criteria[0].id, -1)).constraint).toBe('scores_marks_min');
  const foreign = await pool.query(`INSERT INTO round_criteria (round_id, name, max_marks, weight, position) VALUES ($1, $2, 10, 100, 1) RETURNING criterion_id`, [otherRoundId, unique('Other')]);
  expect((await add(foreign.rows[0].criterion_id, 5)).constraint).toBe('scores_criterion_in_round');
  expect(await add(criteria[0].id, 10)).toBeNull();
});

test('only confirmed entries of the event can be scored', async () => {
  const { assignmentId } = await assignment();
  const err = await errorFrom('INSERT INTO score_sheets (assignment_id, registration_id) VALUES ($1, $2)', [assignmentId, await entry('pending_payment')]);
  expect(err.constraint).toBe('score_sheets_confirmed_entry');
});

test('leaderboard view: average of weighted totals, ties share a rank (1, 1, 3); incomplete sheets do not count', async () => {
  const venue = await pool.query(`INSERT INTO venues (name, venue_type, capacity, location) VALUES ($1, 'hall', 100, 'Block B') RETURNING venue_id`, [unique('Db Rank Hall')]);
  // A fresh round so earlier tests' sheets do not mix in.
  const r = await pool.query(
    `INSERT INTO event_rounds (event_id, venue_id, name, round_order, starts_at, ends_at)
     VALUES ($1, $2, 'Ranking', 3, '2032-03-01T16:00+05:00', '2032-03-01T18:00+05:00') RETURNING round_id`,
    [eventId, venue.rows[0].venue_id]
  );
  const rid = r.rows[0].round_id;
  const crit = await pool.query(`INSERT INTO round_criteria (round_id, name, max_marks, weight, position) VALUES ($1, 'All', 10, 100, 1) RETURNING criterion_id`, [rid]);
  const cid = crit.rows[0].criterion_id;
  const [a, b] = [await assignment(rid), await assignment(rid)];
  const score = async (asg, reg, marks) => {
    const s = await pool.query('INSERT INTO score_sheets (assignment_id, registration_id) VALUES ($1, $2) RETURNING sheet_id', [asg.assignmentId, reg]);
    if (marks !== null) await pool.query('INSERT INTO scores (sheet_id, criterion_id, marks) VALUES ($1, $2, $3)', [s.rows[0].sheet_id, cid, marks]);
  };
  const [x, y, z] = [await entry(), await entry(), await entry()];
  await score(a, x, 8); await score(b, x, 9); // 8.50
  await score(a, y, 8.5); // 8.50
  await score(a, z, 7); await score(b, z, null); // b's sheet has no marks: ignored -> 7.00
  const { rows } = await pool.query('SELECT registration_id, score, rank, judges_scored FROM v_round_leaderboard WHERE round_id = $1 ORDER BY rank, registration_id', [rid]);
  expect(rows.map((row) => [row.registration_id, Number(row.score), row.rank, row.judges_scored])).toEqual([
    [x, 8.5, 1, 2],
    [y, 8.5, 1, 1],
    [z, 7, 3, 1],
  ]);
});

test('after publishing, scores are locked and the round cannot be un-published', async () => {
  const venue = await pool.query(`INSERT INTO venues (name, venue_type, capacity, location) VALUES ($1, 'hall', 100, 'Block D') RETURNING venue_id`, [unique('Db Lock Hall')]);
  const r = await pool.query(
    `INSERT INTO event_rounds (event_id, venue_id, name, round_order, starts_at, ends_at)
     VALUES ($1, $2, 'Locked', 4, '2032-03-01T09:00+05:00', '2032-03-01T10:00+05:00') RETURNING round_id`,
    [eventId, venue.rows[0].venue_id]
  );
  const rid = r.rows[0].round_id;
  const crit = await pool.query(`INSERT INTO round_criteria (round_id, name, max_marks, weight, position) VALUES ($1, 'All', 10, 100, 1) RETURNING criterion_id`, [rid]);
  const asg = await assignment(rid);
  const s = await pool.query('INSERT INTO score_sheets (assignment_id, registration_id) VALUES ($1, $2) RETURNING sheet_id', [asg.assignmentId, await entry()]);
  await pool.query('INSERT INTO scores (sheet_id, criterion_id, marks) VALUES ($1, $2, 6)', [s.rows[0].sheet_id, crit.rows[0].criterion_id]);
  await pool.query('UPDATE event_rounds SET results_published = TRUE WHERE round_id = $1', [rid]);

  expect((await errorFrom('UPDATE scores SET marks = 9 WHERE sheet_id = $1', [s.rows[0].sheet_id])).constraint).toBe('scores_round_published');
  expect((await errorFrom('UPDATE event_rounds SET results_published = FALSE WHERE round_id = $1', [rid])).constraint).toBe('event_rounds_results_locked');
  // Criteria that have marks cannot be deleted.
  expect((await errorFrom('DELETE FROM round_criteria WHERE round_id = $1', [rid])).code).toBe('23503');
});

test('winners: places 1 to 3 only, one row per entry', async () => {
  const reg = await entry();
  const insert = (place) => errorFrom('INSERT INTO event_winners (event_id, registration_id, place, score) VALUES ($1, $2, $3, 9.5)', [eventId, reg, place]);
  expect((await insert(4)).constraint).toBe('event_winners_place_range');
  expect(await insert(1)).toBeNull();
  expect((await insert(2)).code).toBe('23505');
});
