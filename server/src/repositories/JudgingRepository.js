// Judge assignments, score sheets, marks and winners (SRS 3.5). Only SQL
// lives here; the rules are in ScoreSheet, Leaderboard and ScoringService.
const BaseRepository = require('./BaseRepository');

class JudgingRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'judge_assignments', idColumn: 'assignment_id' });
  }

  // ---- judges and assignments ----------------------------------------------------

  // Active Judge accounts an organizer can pick from.
  async judges(client = null) {
    const rows = await this.query(
      `SELECT user_id, full_name, email FROM users WHERE role = 'judge' AND is_active ORDER BY full_name`,
      [],
      client
    );
    return rows.map((r) => ({ id: r.user_id, fullName: r.full_name, email: r.email }));
  }

  async findJudge(userId, client = null) {
    const rows = await this.query(`SELECT user_id, role, is_active FROM users WHERE user_id = $1`, [userId], client);
    return rows[0] ? { id: rows[0].user_id, role: rows[0].role, isActive: rows[0].is_active } : null;
  }

  // The round's event, or null.
  async eventIdOfRound(roundId, client = null) {
    const rows = await this.query('SELECT event_id FROM event_rounds WHERE round_id = $1', [roundId], client);
    return rows[0]?.event_id ?? null;
  }

  // Serializes saving and publishing on one round.
  async lockRound(roundId, client) {
    const rows = await this.query('SELECT results_published FROM event_rounds WHERE round_id = $1 FOR UPDATE', [roundId], client);
    return rows[0] ? { resultsPublished: rows[0].results_published } : null;
  }

  // Map<roundId, [{ assignmentId, judgeId, name, email, sheetsDone }]> for an event.
  async assignmentsForEvent(eventId, client = null) {
    const rows = await this.query(
      `SELECT a.assignment_id, a.round_id, a.judge_id, u.full_name, u.email,
              (SELECT count(*)::INT FROM v_judge_totals t WHERE t.round_id = a.round_id AND t.judge_id = a.judge_id) AS sheets_done
         FROM judge_assignments a
         JOIN event_rounds r ON r.round_id = a.round_id
         JOIN users u ON u.user_id = a.judge_id
        WHERE r.event_id = $1
        ORDER BY a.round_id, u.full_name`,
      [eventId],
      client
    );
    const byRound = new Map();
    for (const r of rows) {
      if (!byRound.has(r.round_id)) byRound.set(r.round_id, []);
      byRound.get(r.round_id).push({ assignmentId: r.assignment_id, judgeId: r.judge_id, name: r.full_name, email: r.email, sheetsDone: r.sheets_done });
    }
    return byRound;
  }

  async findAssignment(roundId, judgeId, client = null) {
    const rows = await this.query(
      `SELECT a.assignment_id, (SELECT count(*)::INT FROM score_sheets s WHERE s.assignment_id = a.assignment_id) AS sheets
         FROM judge_assignments a WHERE a.round_id = $1 AND a.judge_id = $2`,
      [roundId, judgeId],
      client
    );
    return rows[0] ? { id: rows[0].assignment_id, sheets: rows[0].sheets } : null;
  }

  async assign(roundId, judgeId, assignedBy, client = null) {
    const rows = await this.query(
      'INSERT INTO judge_assignments (round_id, judge_id, assigned_by) VALUES ($1, $2, $3) RETURNING assignment_id',
      [roundId, judgeId, assignedBy],
      client
    );
    return rows[0].assignment_id;
  }

  async unassign(assignmentId, client = null) {
    await this.query('DELETE FROM judge_assignments WHERE assignment_id = $1', [assignmentId], client);
  }

  // FR-JDG-02: the rounds a judge is assigned to, with the event and progress.
  async roundsForJudge(judgeId, client = null) {
    const rows = await this.query(
      `SELECT r.round_id, r.name AS round_name, r.round_order, r.starts_at, r.ends_at, r.results_published,
              e.event_id, e.title AS event_title, e.status AS event_status,
              (SELECT count(*)::INT FROM registrations g WHERE g.event_id = e.event_id AND g.status = 'confirmed') AS entries,
              (SELECT count(*)::INT FROM v_judge_totals t WHERE t.round_id = r.round_id AND t.judge_id = a.judge_id) AS scored
         FROM judge_assignments a
         JOIN event_rounds r ON r.round_id = a.round_id AND r.is_active
         JOIN events e ON e.event_id = r.event_id
        WHERE a.judge_id = $1
        ORDER BY r.starts_at, r.round_id`,
      [judgeId],
      client
    );
    return rows.map((r) => ({
      id: r.round_id,
      name: r.round_name,
      order: r.round_order,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      resultsPublished: r.results_published,
      event: { id: r.event_id, title: r.event_title, status: r.event_status },
      entries: r.entries,
      scored: r.scored,
    }));
  }

  // ---- score sheets ----------------------------------------------------------------

  // Map<registrationId, { feedback, marks: { [criterionId]: number }, total, updatedAt }> of one judge.
  async sheetsOf(assignmentId, client = null) {
    const rows = await this.query(
      `SELECT s.sheet_id, s.registration_id, s.feedback, s.updated_at, sc.criterion_id, sc.marks, t.total
         FROM score_sheets s
         LEFT JOIN scores sc ON sc.sheet_id = s.sheet_id
         LEFT JOIN v_judge_totals t ON t.sheet_id = s.sheet_id
        WHERE s.assignment_id = $1`,
      [assignmentId],
      client
    );
    const sheets = new Map();
    for (const r of rows) {
      if (!sheets.has(r.registration_id)) {
        sheets.set(r.registration_id, { feedback: r.feedback, marks: {}, total: r.total === null ? null : Number(r.total), updatedAt: r.updated_at });
      }
      if (r.criterion_id !== null) sheets.get(r.registration_id).marks[r.criterion_id] = Number(r.marks);
    }
    return sheets;
  }

  // Insert or replace one sheet and its marks (inside the caller's transaction).
  async saveSheet(assignmentId, registrationId, sheet, client) {
    const [{ sheet_id: sheetId }] = await this.query(
      `INSERT INTO score_sheets (assignment_id, registration_id, feedback) VALUES ($1, $2, $3)
       ON CONFLICT (assignment_id, registration_id) DO UPDATE SET feedback = EXCLUDED.feedback, updated_at = now()
       RETURNING sheet_id`,
      [assignmentId, registrationId, sheet.feedback],
      client
    );
    for (const { criterionId, marks } of sheet.entries()) {
      await this.query(
        `INSERT INTO scores (sheet_id, criterion_id, marks) VALUES ($1, $2, $3)
         ON CONFLICT (sheet_id, criterion_id) DO UPDATE SET marks = EXCLUDED.marks`,
        [sheetId, criterionId, marks],
        client
      );
    }
    return sheetId;
  }

  // Every complete judge sheet's total for a round: [{ registrationId, judgeId, total }].
  async judgeTotals(roundId, client = null) {
    const rows = await this.query('SELECT registration_id, judge_id, total FROM v_judge_totals WHERE round_id = $1', [roundId], client);
    return rows.map((r) => ({ registrationId: r.registration_id, judgeId: r.judge_id, total: Number(r.total) }));
  }

  // FR-JDG-06: average marks per criterion and the judges' feedback for one entry.
  async breakdown(roundId, registrationId, client = null) {
    const criteria = await this.query(
      `SELECT c.criterion_id, c.name, c.max_marks, c.weight, round(avg(sc.marks), 2) AS average
         FROM v_judge_totals t
         JOIN scores sc ON sc.sheet_id = t.sheet_id
         JOIN round_criteria c ON c.criterion_id = sc.criterion_id
        WHERE t.round_id = $1 AND t.registration_id = $2
        GROUP BY c.criterion_id, c.name, c.max_marks, c.weight, c.position
        ORDER BY c.position`,
      [roundId, registrationId],
      client
    );
    const feedback = await this.query(
      `SELECT s.feedback FROM v_judge_totals t JOIN score_sheets s ON s.sheet_id = t.sheet_id
        WHERE t.round_id = $1 AND t.registration_id = $2 AND s.feedback <> ''
        ORDER BY s.sheet_id`,
      [roundId, registrationId],
      client
    );
    return {
      criteria: criteria.map((c) => ({ id: c.criterion_id, name: c.name, maxMarks: Number(c.max_marks), weight: Number(c.weight), averageMarks: Number(c.average) })),
      feedback: feedback.map((f) => f.feedback),
    };
  }

  // ---- publishing and winners --------------------------------------------------------

  async markPublished(roundId, client) {
    await this.query('UPDATE event_rounds SET results_published = TRUE WHERE round_id = $1', [roundId], client);
  }

  async saveWinners(eventId, winners, client) {
    await this.query('DELETE FROM event_winners WHERE event_id = $1', [eventId], client);
    for (const w of winners) {
      await this.query('INSERT INTO event_winners (event_id, registration_id, place, score) VALUES ($1, $2, $3, $4)', [eventId, w.registrationId, w.place, w.score], client);
    }
  }

  // [{ registrationId, place, score, name, kind }] best first.
  async winners(eventId, client = null) {
    const rows = await this.query(
      `SELECT w.registration_id, w.place, w.score, reg.team_id, t.name AS team_name,
              (SELECT u.full_name FROM registration_members m JOIN users u ON u.user_id = m.user_id
                WHERE m.registration_id = reg.registration_id ORDER BY m.user_id LIMIT 1) AS person
         FROM event_winners w
         JOIN registrations reg ON reg.registration_id = w.registration_id
         LEFT JOIN teams t ON t.team_id = reg.team_id
        WHERE w.event_id = $1
        ORDER BY w.place, w.score DESC`,
      [eventId],
      client
    );
    return rows.map((r) => ({
      registrationId: r.registration_id,
      place: r.place,
      score: Number(r.score),
      kind: r.team_id ? 'team' : 'individual',
      name: r.team_id ? r.team_name : r.person,
    }));
  }

  // Rounds of events that are not drafts, with the event, for the Leaderboards page.
  async visibleRounds(client = null) {
    const rows = await this.query(
      `SELECT r.round_id, r.name, r.round_order, r.results_published, e.event_id, e.title, e.status, e.organizer_id, e.starts_at
         FROM event_rounds r JOIN events e ON e.event_id = r.event_id
        WHERE r.is_active AND e.status <> 'draft'
        ORDER BY e.starts_at DESC, e.event_id, r.round_order`,
      [],
      client
    );
    return rows.map((r) => ({
      id: r.round_id,
      name: r.name,
      order: r.round_order,
      resultsPublished: r.results_published,
      event: { id: r.event_id, title: r.title, status: r.status, organizerId: r.organizer_id, startsAt: r.starts_at },
    }));
  }

  // Round ids a judge is assigned to.
  async assignedRoundIds(judgeId, client = null) {
    const rows = await this.query('SELECT round_id FROM judge_assignments WHERE judge_id = $1', [judgeId], client);
    return new Set(rows.map((r) => r.round_id));
  }
}

module.exports = JudgingRepository;
