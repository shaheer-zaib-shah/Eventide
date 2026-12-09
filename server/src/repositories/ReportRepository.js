// Read-only figures for the reports (SRS 3.10). Every query takes an optional
// date range ('YYYY-MM-DD', Pakistan dates, both ends included) and an
// optional organizer: with one, only that organizer's events are counted.
const BaseRepository = require('./BaseRepository');

const TZ = 'Asia/Karachi';
// An event falls in the range when it starts on one of its days.
const EVENT_IN_RANGE = `($1::date IS NULL OR (e.starts_at AT TIME ZONE '${TZ}')::date >= $1::date)
  AND ($2::date IS NULL OR (e.starts_at AT TIME ZONE '${TZ}')::date <= $2::date)
  AND ($3::int IS NULL OR e.organizer_id = $3)`;

const num = (v) => (v === null || v === undefined ? 0 : Number(v));

class ReportRepository extends BaseRepository {
  /** FR-RPT-01: confirmed registrations per event, per category, per university and gender. */
  async participation({ from = null, to = null, organizerId = null } = {}, client = null) {
    const params = [from, to, organizerId];
    const confirmed = `FROM events e
      JOIN registrations r ON r.event_id = e.event_id AND r.status = 'confirmed'
     WHERE e.status <> 'draft' AND ${EVENT_IN_RANGE}`;
    const members = `FROM events e
      JOIN registrations r ON r.event_id = e.event_id AND r.status = 'confirmed'
      JOIN registration_members m ON m.registration_id = r.registration_id AND m.is_active
      JOIN users u ON u.user_id = m.user_id
     WHERE e.status <> 'draft' AND ${EVENT_IN_RANGE}`;
    const [byEvent, byCategory, byUniversity, byGender] = await Promise.all([
      this.query(
        `SELECT e.event_id, e.title, e.category::text AS category, to_char(e.starts_at AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS day,
                count(DISTINCT r.registration_id)::int AS registrations, count(m.user_id)::int AS participants
           FROM events e
           LEFT JOIN registrations r ON r.event_id = e.event_id AND r.status = 'confirmed'
           LEFT JOIN registration_members m ON m.registration_id = r.registration_id AND m.is_active
          WHERE e.status <> 'draft' AND ${EVENT_IN_RANGE}
          GROUP BY e.event_id ORDER BY e.starts_at, e.title`,
        params,
        client
      ),
      this.query(`SELECT e.category::text AS category, count(*)::int AS registrations ${confirmed} GROUP BY e.category ORDER BY registrations DESC, category`, params, client),
      this.query(`SELECT coalesce(u.university, 'Not given') AS university, count(*)::int AS participants ${members} GROUP BY 1 ORDER BY participants DESC, university`, params, client),
      this.query(`SELECT coalesce(u.gender::text, 'not given') AS gender, count(*)::int AS participants ${members} GROUP BY 1 ORDER BY gender`, params, client),
    ]);
    return { byEvent, byCategory, byUniversity, byGender };
  }

  /** FR-RPT-02: booked minutes ÷ 720 per venue and day (v_venue_utilisation). */
  async venueUse({ from = null, to = null, organizerId = null } = {}, client = null) {
    return this.query(
      `SELECT v.name AS venue, to_char(m.day, 'YYYY-MM-DD') AS day, sum(m.minutes)::int AS booked_minutes,
              round(sum(m.minutes) * 100.0 / 720, 1)::float AS utilisation_pct
         FROM v_round_venue_minutes m
         JOIN venues v ON v.venue_id = m.venue_id
        WHERE ($1::date IS NULL OR m.day >= $1::date) AND ($2::date IS NULL OR m.day <= $2::date)
          AND ($3::int IS NULL OR m.organizer_id = $3)
        GROUP BY v.name, m.day ORDER BY m.day, v.name`,
      [from, to, organizerId],
      client
    );
  }

  /** FR-RPT-03: verified money by payment type, plus what is pending and owed back. */
  async revenue({ from = null, to = null, organizerId = null } = {}, client = null) {
    const rows = await this.query(
      `SELECT p.payment_type::text AS type, p.status::text AS status, count(*)::int AS payments, sum(p.amount) AS amount
         FROM payments p
         LEFT JOIN registrations reg ON reg.registration_id = p.registration_id
         LEFT JOIN sponsorships sp ON sp.sponsorship_id = p.sponsorship_id
         LEFT JOIN events e ON e.event_id = coalesce(reg.event_id, sp.event_id)
        WHERE ($1::date IS NULL OR (p.created_at AT TIME ZONE '${TZ}')::date >= $1::date)
          AND ($2::date IS NULL OR (p.created_at AT TIME ZONE '${TZ}')::date <= $2::date)
          AND ($3::int IS NULL OR e.organizer_id = $3)
        GROUP BY p.payment_type, p.status`,
      [from, to, organizerId],
      client
    );
    return rows.map((r) => ({ ...r, amount: num(r.amount) }));
  }

  /** FR-RPT-04: hostel places taken per night against all open places. */
  async occupancy({ from, to }, client = null) {
    return this.query(
      `SELECT to_char(n.night, 'YYYY-MM-DD') AS night,
              sum(fn_room_guests_on(r.room_id, n.night::date))::int AS guests,
              sum(r.capacity)::int AS places
         FROM generate_series($1::date, $2::date, interval '1 day') AS n(night)
         CROSS JOIN rooms r
        WHERE r.is_active
        GROUP BY n.night ORDER BY n.night`,
      [from, to],
      client
    );
  }

  /** The nights the stays on record cover, for an occupancy report with no dates. */
  async stayRange(client = null) {
    const rows = await this.query(
      `SELECT to_char(min(check_in), 'YYYY-MM-DD') AS first, to_char(max(check_out) - 1, 'YYYY-MM-DD') AS last
         FROM accommodation_requests WHERE status IN ('allocated', 'checked_in', 'checked_out')`,
      [],
      client
    );
    return rows[0]?.first ? { from: rows[0].first, to: rows[0].last } : null;
  }

  /** FR-RPT-04: the winners and their places, as on the published leaderboards. */
  async results({ from = null, to = null, organizerId = null } = {}, client = null) {
    const rows = await this.query(
      `SELECT e.event_id, e.title, w.place, w.score, coalesce(t.name, u.full_name) AS winner
         FROM event_winners w
         JOIN events e ON e.event_id = w.event_id
         JOIN registrations r ON r.registration_id = w.registration_id
         LEFT JOIN teams t ON t.team_id = r.team_id
         LEFT JOIN users u ON u.user_id = r.user_id
        WHERE ${EVENT_IN_RANGE}
        ORDER BY e.starts_at, e.title, w.place, winner`,
      [from, to, organizerId],
      client
    );
    return rows.map((r) => ({ ...r, score: num(r.score) }));
  }
}

module.exports = ReportRepository;
