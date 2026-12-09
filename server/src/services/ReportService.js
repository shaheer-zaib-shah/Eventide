// Reports and analytics (SRS 3.10, UC-18). The Admin sees all data; an
// organizer only their own events (FR-RPT-05). Hostel occupancy covers the
// whole hostel, which the Admin runs, so it is the Admin's alone.
const Report = require('../models/reports/Report');
const P = require('../models/users/permissions');
const { ForbiddenError, ValidationError, RuleViolationError } = require('../errors');

const MAX_NIGHTS = 92; // an occupancy report covers at most about three months
const sum = (rows, key) => rows.reduce((total, row) => total + Number(row[key] ?? 0), 0);

class ReportService {
  #reports;

  constructor({ reportRepository }) {
    this.#reports = reportRepository;
  }

  /** @returns {Promise<Report>} */
  async report(user, type, { from = null, to = null } = {}) {
    if (!Report.TYPES.includes(type)) throw new ValidationError(`type: must be one of ${Report.TYPES.join(', ')}`, { field: 'type' });
    if (from && to && from > to) throw new ValidationError('to: must be on or after the start date', { field: 'to' });
    const scope = this.#scope(user);
    const filter = { from, to, organizerId: scope === 'own' ? user.getId() : null };
    const build = { participation: this.#participation, venues: this.#venues, revenue: this.#revenue, occupancy: this.#occupancy, results: this.#results }[type];
    return build.call(this, filter, scope, user);
  }

  #scope(user) {
    if (user.can(P.REPORT_VIEW_ALL)) return 'all';
    if (user.can(P.REPORT_VIEW_OWN)) return 'own';
    throw new ForbiddenError('You cannot see reports.');
  }

  // FR-RPT-01: totals equal the confirmed registrations.
  async #participation(filter, scope) {
    const { byEvent, byCategory, byUniversity, byGender } = await this.#reports.participation(filter);
    return new Report({
      type: 'participation',
      title: 'Participation',
      from: filter.from,
      to: filter.to,
      scope,
      totals: [
        { label: 'Confirmed registrations', value: sum(byEvent, 'registrations') },
        { label: 'Participants', value: sum(byEvent, 'participants') },
        { label: 'Events', value: byEvent.length },
      ],
      tables: [
        { key: 'byEvent', title: 'Per event', columns: [{ key: 'title', label: 'Event' }, { key: 'category', label: 'Category' }, { key: 'day', label: 'Starts' }, { key: 'registrations', label: 'Registrations' }, { key: 'participants', label: 'Participants' }], rows: byEvent.map(({ event_id: _id, ...row }) => row) },
        { key: 'byCategory', title: 'Per category', columns: [{ key: 'category', label: 'Category' }, { key: 'registrations', label: 'Registrations' }], rows: byCategory },
        { key: 'byUniversity', title: 'Per university', columns: [{ key: 'university', label: 'University' }, { key: 'participants', label: 'Participants' }], rows: byUniversity },
        { key: 'byGender', title: 'Per gender', columns: [{ key: 'gender', label: 'Gender' }, { key: 'participants', label: 'Participants' }], rows: byGender },
      ],
    });
  }

  // FR-RPT-02: one 3-hour booking in a 12-hour day is 25%.
  async #venues(filter, scope) {
    const rows = await this.#reports.venueUse(filter);
    return new Report({
      type: 'venues',
      title: 'Venue utilisation (08:00-20:00)',
      from: filter.from,
      to: filter.to,
      scope,
      totals: [{ label: 'Booked hours', value: Math.round((sum(rows, 'booked_minutes') / 60) * 10) / 10 }],
      tables: [
        {
          key: 'byVenueDay',
          title: 'Per venue and day',
          columns: [{ key: 'venue', label: 'Venue' }, { key: 'day', label: 'Day' }, { key: 'booked_minutes', label: 'Booked minutes' }, { key: 'utilisation_pct', label: 'Utilisation %', unit: '%' }],
          rows,
        },
      ],
    });
  }

  // FR-RPT-03: the verified total equals the verified payments in the database.
  async #revenue(filter, scope) {
    const rows = await this.#reports.revenue(filter);
    const total = (status) => sum(rows.filter((r) => r.status === status), 'amount');
    const types = ['registration', 'sponsorship', 'accommodation'].filter((t) => scope === 'all' || t !== 'accommodation');
    const byType = types.map((type) => {
      const verified = rows.find((r) => r.type === type && r.status === 'verified');
      return { type, payments: verified?.payments ?? 0, amount: verified?.amount ?? 0 };
    });
    return new Report({
      type: 'revenue',
      title: 'Revenue',
      from: filter.from,
      to: filter.to,
      scope,
      totals: [
        { label: 'Verified', value: total('verified'), unit: 'PKR' },
        { label: 'Pending', value: total('pending'), unit: 'PKR' },
        { label: 'Refund pending', value: total('refund_pending'), unit: 'PKR' },
      ],
      tables: [{ key: 'byType', title: 'Verified by payment type', columns: [{ key: 'type', label: 'Payment type' }, { key: 'payments', label: 'Payments' }, { key: 'amount', label: 'Amount (PKR)', unit: 'PKR' }], rows: byType }],
    });
  }

  // FR-RPT-04: places taken per night out of every open place.
  async #occupancy(filter, scope) {
    if (scope !== 'all') throw new ForbiddenError('Hostel occupancy is for the Admin, who runs the hostel.');
    if (filter.from && filter.to && (Date.parse(filter.to) - Date.parse(filter.from)) / 86400000 >= MAX_NIGHTS) {
      throw new RuleViolationError(`An occupancy report covers at most ${MAX_NIGHTS} nights; pick a shorter range.`);
    }
    const range = filter.from && filter.to ? { from: filter.from, to: filter.to } : await this.#fillRange(filter);
    const rows = range ? await this.#reports.occupancy(range) : [];
    const withPct = rows.map((r) => ({ ...r, occupancy_pct: r.places ? Math.round((r.guests / r.places) * 1000) / 10 : 0 }));
    const busiest = withPct.reduce((best, r) => (r.guests > (best?.guests ?? -1) ? r : best), null);
    return new Report({
      type: 'occupancy',
      title: 'Hostel occupancy',
      from: range?.from ?? filter.from,
      to: range?.to ?? filter.to,
      scope,
      totals: [
        { label: 'Guest nights', value: sum(withPct, 'guests') },
        { label: 'Busiest night', value: busiest ? busiest.guests : 0 },
      ],
      tables: [{ key: 'byNight', title: 'Per night', columns: [{ key: 'night', label: 'Night' }, { key: 'guests', label: 'Guests' }, { key: 'places', label: 'Places' }, { key: 'occupancy_pct', label: 'Occupancy %', unit: '%' }], rows: withPct }],
    });
  }

  // FR-RPT-04: the same winners as the published leaderboards.
  async #results(filter, scope) {
    const rows = await this.#reports.results(filter);
    return new Report({
      type: 'results',
      title: 'Competition results',
      from: filter.from,
      to: filter.to,
      scope,
      totals: [{ label: 'Events with results', value: new Set(rows.map((r) => r.event_id)).size }],
      tables: [{ key: 'winners', title: 'Winners', columns: [{ key: 'title', label: 'Event' }, { key: 'place', label: 'Place' }, { key: 'winner', label: 'Winner' }, { key: 'score', label: 'Score' }], rows: rows.map(({ event_id: _id, ...row }) => row) }],
    });
  }

  // No dates: the nights of the stays on record; one date: up to a month from it.
  async #fillRange({ from, to }) {
    const known = await this.#reports.stayRange();
    const start = from ?? known?.from ?? null;
    let end = to ?? known?.to ?? null;
    if (!start || !end) return null;
    if (start > end) return { from: start, to: start };
    const days = (Date.parse(end) - Date.parse(start)) / 86400000;
    if (days >= MAX_NIGHTS) end = new Date(Date.parse(start) + (MAX_NIGHTS - 1) * 86400000).toISOString().slice(0, 10);
    return { from: start, to: end };
  }
}

module.exports = ReportService;
