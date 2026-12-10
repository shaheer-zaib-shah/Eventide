// Read-only figures for the role dashboards (Module 10). Every method is for
// one user's own dashboard: it takes that user's id and counts only what is
// theirs (an organizer's events, a judge's rounds, a sponsor's contracts...).
// The Admin's figures cover all of Eventide.
const BaseRepository = require('./BaseRepository');

const TZ = 'Asia/Karachi';
const TODAY = `(now() AT TIME ZONE '${TZ}')::date`;
// The registration r has a payment waiting for the organizer's review.
const UNDER_REVIEW = `EXISTS (SELECT 1 FROM payments p WHERE p.registration_id = r.registration_id AND p.status = 'pending')`;
const num = (v) => (v === null || v === undefined ? 0 : Number(v));

class DashboardRepository extends BaseRepository {
  // ---- participant ----------------------------------------------------------

  /** Places held, payments due, and the current hostel stay. */
  async participantSummary(userId, client = null) {
    // A place whose payment is under review is not "waiting for payment": it waits for the organizer.
    const [places] = await this.query(
      `SELECT count(*) FILTER (WHERE r.status = 'confirmed')::int AS confirmed,
              count(*) FILTER (WHERE r.status = 'pending_payment' AND NOT ${UNDER_REVIEW})::int AS pending_payment,
              count(*) FILTER (WHERE r.status = 'pending_payment' AND ${UNDER_REVIEW})::int AS under_review,
              min(r.hold_expires_at) FILTER (WHERE r.status = 'pending_payment' AND NOT ${UNDER_REVIEW}) AS next_hold_ends_at
         FROM registration_members m
         JOIN registrations r ON r.registration_id = m.registration_id
         JOIN events e ON e.event_id = r.event_id AND e.status <> 'cancelled'
        WHERE m.user_id = $1 AND m.is_active`,
      [userId],
      client
    );
    const [stay] = await this.query(
      `SELECT q.request_id, q.status::text AS status, q.room_type::text AS room_type,
              to_char(q.check_in, 'YYYY-MM-DD') AS check_in, to_char(q.check_out, 'YYYY-MM-DD') AS check_out, room.name AS room_name
         FROM accommodation_requests q
         LEFT JOIN room_allocations a ON a.request_id = q.request_id
         LEFT JOIN rooms room ON room.room_id = a.room_id
        WHERE q.participant_id = $1 AND q.status IN ('pending_payment', 'waitlisted', 'allocated', 'checked_in')
        ORDER BY q.request_id DESC LIMIT 1`,
      [userId],
      client
    );
    return {
      confirmed: places.confirmed,
      pendingPayment: places.pending_payment,
      paymentsUnderReview: places.under_review,
      nextHoldEndsAt: places.next_hold_ends_at,
      stay: stay
        ? { id: stay.request_id, status: stay.status, roomType: stay.room_type, checkIn: stay.check_in, checkOut: stay.check_out, roomName: stay.room_name }
        : null,
    };
  }

  /** Rounds still to come in events the participant holds a place in (S2). */
  async upcomingRounds(userId, client = null) {
    const rows = await this.query(
      `SELECT r.registration_id, r.status::text AS status, ${UNDER_REVIEW} AS payment_under_review, e.event_id, e.title, e.category::text AS category, t.name AS team_name,
              er.round_id, er.name AS round_name, v.name AS venue, er.starts_at, er.ends_at
         FROM registration_members m
         JOIN registrations r ON r.registration_id = m.registration_id AND r.status IN ('confirmed', 'pending_payment')
         JOIN events e ON e.event_id = r.event_id AND e.status IN ('published', 'ongoing')
         LEFT JOIN teams t ON t.team_id = r.team_id
         JOIN event_rounds er ON er.event_id = e.event_id AND er.is_active AND er.ends_at >= now()
         JOIN venues v ON v.venue_id = er.venue_id
        WHERE m.user_id = $1 AND m.is_active
        ORDER BY er.starts_at, e.title
        LIMIT 8`,
      [userId],
      client
    );
    return rows.map((r) => ({
      registrationId: r.registration_id,
      status: r.status,
      paymentUnderReview: r.payment_under_review,
      event: { id: r.event_id, title: r.title, category: r.category },
      teamName: r.team_name,
      round: { id: r.round_id, name: r.round_name, venue: r.venue, startsAt: r.starts_at, endsAt: r.ends_at },
    }));
  }

  /** The participant's score and rank in every round whose results are published. */
  async myResults(userId, client = null) {
    const rows = await this.query(
      `SELECT e.event_id, e.title, e.category::text AS category, er.round_id, er.name AS round_name, lb.score, lb.rank,
              (SELECT count(*)::int FROM v_round_leaderboard x WHERE x.round_id = er.round_id) AS ranked
         FROM registration_members m
         JOIN v_round_leaderboard lb ON lb.registration_id = m.registration_id
         JOIN event_rounds er ON er.round_id = lb.round_id AND er.results_published
         JOIN events e ON e.event_id = er.event_id
        WHERE m.user_id = $1 AND m.is_active
        ORDER BY er.starts_at DESC
        LIMIT 6`,
      [userId],
      client
    );
    return rows.map((r) => ({ event: { id: r.event_id, title: r.title, category: r.category }, round: { id: r.round_id, name: r.round_name }, score: num(r.score), rank: r.rank, ranked: r.ranked }));
  }

  // ---- organizer ------------------------------------------------------------

  /** Counts over the organizer's own events: entries, payments to verify, income. */
  async organizerSummary(organizerId, client = null) {
    const [events] = await this.query(
      `SELECT count(*)::int AS events,
              count(*) FILTER (WHERE status = 'ongoing')::int AS ongoing,
              count(*) FILTER (WHERE status = 'published')::int AS open,
              count(*) FILTER (WHERE status = 'draft')::int AS drafts
         FROM events WHERE organizer_id = $1`,
      [organizerId],
      client
    );
    const [entries] = await this.query(
      `SELECT count(*)::int AS confirmed FROM registrations r
         JOIN events e ON e.event_id = r.event_id
        WHERE e.organizer_id = $1 AND e.status <> 'cancelled' AND r.status = 'confirmed'`,
      [organizerId],
      client
    );
    // Registration and sponsorship payments are the organizer's; stays are the Admin's.
    const [money] = await this.query(
      `SELECT count(*) FILTER (WHERE p.status = 'pending')::int AS to_verify,
              min(p.created_at) FILTER (WHERE p.status = 'pending') AS oldest_pending_at,
              coalesce(sum(p.amount) FILTER (WHERE p.status = 'verified'), 0) AS verified,
              coalesce(sum(p.amount) FILTER (WHERE p.status = 'pending'), 0) AS pending
         FROM payments p
         LEFT JOIN registrations r ON r.registration_id = p.registration_id
         LEFT JOIN sponsorships s ON s.sponsorship_id = p.sponsorship_id
         JOIN events e ON e.event_id = coalesce(r.event_id, s.event_id)
        WHERE e.organizer_id = $1`,
      [organizerId],
      client
    );
    const [tasks] = await this.query(
      `SELECT (SELECT count(*)::int FROM event_rounds er JOIN events e ON e.event_id = er.event_id
                WHERE e.organizer_id = $1 AND e.status IN ('published', 'ongoing') AND er.is_active AND er.ends_at >= now()
                  AND NOT EXISTS (SELECT 1 FROM judge_assignments a WHERE a.round_id = er.round_id)) AS rounds_without_judge,
              (SELECT count(DISTINCT q.request_id)::int FROM accommodation_requests q
                 JOIN registration_members m ON m.user_id = q.participant_id AND m.is_active
                 JOIN registrations r ON r.registration_id = m.registration_id AND r.status = 'confirmed'
                 JOIN events e ON e.event_id = r.event_id AND e.organizer_id = $1
                WHERE q.status = 'allocated' AND q.check_in = ${TODAY}) AS guests_arriving_today`,
      [organizerId],
      client
    );
    return {
      events: events.events,
      ongoing: events.ongoing,
      open: events.open,
      drafts: events.drafts,
      confirmedEntries: entries.confirmed,
      paymentsToVerify: money.to_verify,
      oldestPendingAt: money.oldest_pending_at,
      incomeVerified: num(money.verified),
      incomePending: num(money.pending),
      roundsWithoutJudge: tasks.rounds_without_judge,
      guestsArrivingToday: tasks.guests_arriving_today,
    };
  }

  /** The organizer's events that are not over, soonest first, with their seats. */
  async organizerEvents(organizerId, client = null) {
    const rows = await this.query(
      `SELECT e.event_id, e.title, e.category::text AS category, e.status::text AS status, e.starts_at, e.ends_at, s.max_entries, s.entries_taken, s.entries_left,
              (SELECT count(*)::int FROM registrations r WHERE r.event_id = e.event_id AND r.status = 'confirmed') AS confirmed
         FROM events e
         JOIN v_event_seats s ON s.event_id = e.event_id
        WHERE e.organizer_id = $1 AND e.status IN ('draft', 'published', 'ongoing')
        ORDER BY e.starts_at, e.title
        LIMIT 8`,
      [organizerId],
      client
    );
    return rows.map(eventRow);
  }

  // ---- judge ----------------------------------------------------------------

  /** Rounds the judge is assigned to, with how many entries they have fully scored. */
  async judgeRounds(judgeId, client = null) {
    const rows = await this.query(
      `SELECT er.round_id, er.name AS round_name, er.starts_at, er.ends_at, er.results_published, v.name AS venue, e.event_id, e.title, e.category::text AS category,
              (SELECT count(*)::int FROM registrations r WHERE r.event_id = e.event_id AND r.status = 'confirmed') AS entries,
              (SELECT count(*)::int FROM v_judge_totals t WHERE t.round_id = er.round_id AND t.judge_id = $1) AS scored
         FROM judge_assignments a
         JOIN event_rounds er ON er.round_id = a.round_id AND er.is_active
         JOIN events e ON e.event_id = er.event_id AND e.status <> 'cancelled'
         JOIN venues v ON v.venue_id = er.venue_id
        WHERE a.judge_id = $1
        ORDER BY er.results_published, er.starts_at
        LIMIT 12`,
      [judgeId],
      client
    );
    return rows.map((r) => ({
      event: { id: r.event_id, title: r.title, category: r.category },
      round: { id: r.round_id, name: r.round_name, venue: r.venue, startsAt: r.starts_at, endsAt: r.ends_at, resultsPublished: r.results_published },
      entries: r.entries,
      scored: r.scored,
    }));
  }

  // ---- sponsor --------------------------------------------------------------

  /** The sponsor's contracts with their deliverables done. */
  async sponsorships(sponsorId, client = null) {
    const rows = await this.query(
      `SELECT s.sponsorship_id, s.status::text AS status, s.price, s.activated_at, e.event_id, e.title, e.category::text AS category, p.name AS package_name,
              (SELECT count(*)::int FROM sponsorship_deliverables d WHERE d.sponsorship_id = s.sponsorship_id) AS deliverables,
              (SELECT count(*)::int FROM sponsorship_deliverables d WHERE d.sponsorship_id = s.sponsorship_id AND d.status = 'delivered') AS delivered
         FROM sponsorships s
         JOIN events e ON e.event_id = s.event_id
         JOIN sponsorship_packages p ON p.package_id = s.package_id
        WHERE s.sponsor_id = $1 AND s.status <> 'cancelled'
        ORDER BY s.status = 'active' DESC, e.starts_at`,
      [sponsorId],
      client
    );
    return rows.map((r) => ({
      id: r.sponsorship_id,
      status: r.status,
      price: num(r.price),
      activatedAt: r.activated_at,
      event: { id: r.event_id, title: r.title, category: r.category },
      packageName: r.package_name,
      deliverables: r.deliverables,
      delivered: r.delivered,
    }));
  }

  // ---- admin ----------------------------------------------------------------

  /** Accounts, events, payments waiting and the hostel tonight, over all of Eventide. */
  async adminSummary(client = null) {
    const roles = await this.query(
      `SELECT role::text AS role, count(*)::int AS n FROM users WHERE is_active GROUP BY role ORDER BY role`,
      [],
      client
    );
    const [events] = await this.query(
      `SELECT count(*) FILTER (WHERE status IN ('published', 'ongoing'))::int AS live,
              count(*) FILTER (WHERE status = 'ongoing')::int AS ongoing
         FROM events`,
      [],
      client
    );
    const [rest] = await this.query(
      `SELECT (SELECT count(*)::int FROM payments WHERE status = 'pending' AND payment_type = 'accommodation') AS stay_payments_to_verify,
              (SELECT count(*)::int FROM payments WHERE status = 'pending') AS payments_pending,
              (SELECT count(*)::int FROM payments WHERE status = 'refund_pending') AS refunds_pending,
              (SELECT count(*)::int FROM accommodation_requests WHERE status = 'waitlisted') AS waitlisted,
              (SELECT coalesce(sum(capacity), 0)::int FROM rooms WHERE is_active) AS places,
              (SELECT count(*)::int FROM accommodation_requests q
                WHERE q.status IN ('allocated', 'checked_in') AND q.check_in <= ${TODAY} AND q.check_out > ${TODAY}) AS guests_tonight`,
      [],
      client
    );
    const byRole = Object.fromEntries(roles.map((r) => [r.role, r.n]));
    return {
      accounts: roles.reduce((sum, r) => sum + r.n, 0),
      accountsByRole: ['participant', 'organizer', 'judge', 'sponsor', 'admin'].map((role) => ({ role, count: byRole[role] ?? 0 })),
      eventsLive: events.live,
      eventsOngoing: events.ongoing,
      paymentsPending: rest.payments_pending,
      stayPaymentsToVerify: rest.stay_payments_to_verify,
      refundsPending: rest.refunds_pending,
      waitlisted: rest.waitlisted,
      hostelTonight: { guests: rest.guests_tonight, places: rest.places },
    };
  }

  /** Published and running events on Eventide, soonest first. */
  async liveEvents(client = null) {
    const rows = await this.query(
      `SELECT e.event_id, e.title, e.category::text AS category, e.status::text AS status, e.starts_at, e.ends_at, s.max_entries, s.entries_taken, s.entries_left, u.full_name AS organizer,
              (SELECT count(*)::int FROM registrations r WHERE r.event_id = e.event_id AND r.status = 'confirmed') AS confirmed
         FROM events e
         JOIN v_event_seats s ON s.event_id = e.event_id
         JOIN users u ON u.user_id = e.organizer_id
        WHERE e.status IN ('published', 'ongoing')
        ORDER BY e.status = 'ongoing' DESC, e.starts_at, e.title
        LIMIT 8`,
      [],
      client
    );
    return rows.map((r) => ({ ...eventRow(r), organizer: r.organizer }));
  }
}

function eventRow(r) {
  return {
    id: r.event_id,
    title: r.title,
    category: r.category,
    status: r.status,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    maxEntries: r.max_entries,
    entriesTaken: r.entries_taken,
    entriesLeft: r.entries_left,
    confirmed: r.confirmed,
  };
}

module.exports = DashboardRepository;
