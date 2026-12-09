// Sponsorship packages, sponsorships and their deliverables (SRS 3.8). Only SQL
// lives here; the rules are in the sponsorship models and SponsorshipService.
const BaseRepository = require('./BaseRepository');
const Sponsorship = require('../models/sponsorship/Sponsorship');
const SponsorshipPackage = require('../models/sponsorship/SponsorshipPackage');

const SELECT = `SELECT s.sponsorship_id, s.status, s.price, s.benefits, s.terms_accepted_at, s.activated_at, s.cancelled_at,
       s.sponsor_id, u.full_name AS sponsor_name, u.company_name,
       e.event_id, e.title AS event_title, e.starts_at, e.status AS event_status, e.organizer_id, o.full_name AS organizer_name,
       pk.package_id, pk.name AS package_name
  FROM sponsorships s
  JOIN users u ON u.user_id = s.sponsor_id
  JOIN events e ON e.event_id = s.event_id
  JOIN users o ON o.user_id = e.organizer_id
  JOIN sponsorship_packages pk ON pk.package_id = s.package_id`;

const ORDER = 'ORDER BY e.starts_at, pk.rank, s.sponsorship_id';

class SponsorshipRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'sponsorships', idColumn: 'sponsorship_id' });
  }

  mapRow(row, deliverables = []) {
    return new Sponsorship({
      id: row.sponsorship_id,
      sponsor: { id: row.sponsor_id, name: row.sponsor_name, companyName: row.company_name },
      event: { id: row.event_id, title: row.event_title, startsAt: row.starts_at, status: row.event_status, organizerId: row.organizer_id, organizerName: row.organizer_name },
      pkg: { id: row.package_id, name: row.package_name, benefits: row.benefits },
      price: row.price,
      status: row.status,
      termsAcceptedAt: row.terms_accepted_at,
      activatedAt: row.activated_at,
      cancelledAt: row.cancelled_at,
      deliverables,
    });
  }

  // ---- packages (FR-SPN-01) -------------------------------------------------------

  // With an event: how many of its slots each package has left.
  async packages(eventId = null, client = null) {
    const rows = await this.query(
      `SELECT p.package_id, p.name, p.rank, p.price, p.max_sponsors, p.benefits,
              CASE WHEN $1::int IS NULL THEN NULL ELSE
                (SELECT count(*) FROM sponsorships s WHERE s.package_id = p.package_id AND s.event_id = $1 AND s.status <> 'cancelled')::int END AS taken
         FROM sponsorship_packages p ORDER BY p.rank`,
      [eventId],
      client
    );
    return rows.map(SponsorshipRepository.#package);
  }

  async findPackage(packageId, client = null, { eventId = null } = {}) {
    return (await this.packages(eventId, client)).find((p) => p.id === packageId) ?? null;
  }

  async updatePackage(packageId, { price, maxSponsors, benefits }, client = null) {
    await this.query('UPDATE sponsorship_packages SET price = $1, max_sponsors = $2, benefits = $3 WHERE package_id = $4', [price, maxSponsors, benefits, packageId], client);
  }

  // ---- sponsorships (FR-SPN-02..04) -----------------------------------------------

  // FR-SPN-02: the contract is accepted now; price and benefits are copied from the package.
  async create({ sponsorId, eventId, packageId }, client = null) {
    const rows = await this.query(
      `INSERT INTO sponsorships (sponsor_id, event_id, package_id, price, benefits, terms_accepted_at)
       SELECT $1, $2, package_id, price, benefits, now() FROM sponsorship_packages WHERE package_id = $3
       RETURNING sponsorship_id`,
      [sponsorId, eventId, packageId],
      client
    );
    return rows[0].sponsorship_id;
  }

  async findById(sponsorshipId, client = null) {
    const rows = await this.query(`${SELECT} WHERE s.sponsorship_id = $1`, [sponsorshipId], client);
    if (!rows.length) return null;
    const deliverables = await this.#deliverablesOf([sponsorshipId], client);
    return this.mapRow(rows[0], deliverables.get(sponsorshipId) ?? []);
  }

  async lock(sponsorshipId, client) {
    await this.query('SELECT 1 FROM sponsorships WHERE sponsorship_id = $1 FOR UPDATE', [sponsorshipId], client);
  }

  // A sponsor's own; an organizer's events (organizerId); everything for the Admin.
  async list({ sponsorId = null, organizerId = null, eventId = null, status = null } = {}, client = null) {
    const rows = await this.query(
      `${SELECT} WHERE ($1::int IS NULL OR s.sponsor_id = $1) AND ($2::int IS NULL OR e.organizer_id = $2)
         AND ($3::int IS NULL OR s.event_id = $3) AND ($4::sponsorship_status IS NULL OR s.status = $4) ${ORDER}`,
      [sponsorId, organizerId, eventId, status],
      client
    );
    const deliverables = await this.#deliverablesOf(
      rows.map((r) => r.sponsorship_id),
      client
    );
    return rows.map((r) => this.mapRow(r, deliverables.get(r.sponsorship_id) ?? []));
  }

  // FR-SPN-03: ACTIVE, with one pending deliverable per benefit accepted.
  async activate(sponsorshipId, client) {
    await this.query("UPDATE sponsorships SET status = 'active', activated_at = now() WHERE sponsorship_id = $1 AND status = 'pending_payment'", [sponsorshipId], client);
    await this.query(
      `INSERT INTO sponsorship_deliverables (sponsorship_id, position, description)
       SELECT s.sponsorship_id, b.ord, b.benefit FROM sponsorships s, unnest(s.benefits) WITH ORDINALITY AS b(benefit, ord)
        WHERE s.sponsorship_id = $1
       ON CONFLICT (sponsorship_id, position) DO NOTHING`,
      [sponsorshipId],
      client
    );
  }

  async cancel(sponsorshipId, client = null) {
    await this.query("UPDATE sponsorships SET status = 'cancelled', cancelled_at = now() WHERE sponsorship_id = $1 AND status <> 'cancelled'", [sponsorshipId], client);
  }

  // ---- deliverables (FR-SPN-04) ---------------------------------------------------

  async findDeliverable(deliverableId, client = null) {
    const rows = await this.query('SELECT deliverable_id, sponsorship_id, description, status FROM sponsorship_deliverables WHERE deliverable_id = $1', [deliverableId], client);
    return rows.length ? { id: rows[0].deliverable_id, sponsorshipId: rows[0].sponsorship_id, description: rows[0].description, status: rows[0].status } : null;
  }

  async updateDeliverable(deliverableId, status, userId, client = null) {
    await this.query('UPDATE sponsorship_deliverables SET status = $1, updated_by = $2 WHERE deliverable_id = $3', [status, userId, deliverableId], client);
  }

  // ---- helpers --------------------------------------------------------------------

  async #deliverablesOf(sponsorshipIds, client) {
    const map = new Map();
    if (!sponsorshipIds.length) return map;
    const rows = await this.query(
      `SELECT deliverable_id, sponsorship_id, description, status, updated_at FROM sponsorship_deliverables
        WHERE sponsorship_id = ANY($1::int[]) ORDER BY sponsorship_id, position`,
      [sponsorshipIds],
      client
    );
    for (const r of rows) {
      if (!map.has(r.sponsorship_id)) map.set(r.sponsorship_id, []);
      map.get(r.sponsorship_id).push({ id: r.deliverable_id, description: r.description, status: r.status, updatedAt: r.updated_at });
    }
    return map;
  }

  static #package(row) {
    return new SponsorshipPackage({ id: row.package_id, name: row.name, rank: row.rank, price: row.price, maxSponsors: row.max_sponsors, benefits: row.benefits, taken: row.taken });
  }
}

module.exports = SponsorshipRepository;
