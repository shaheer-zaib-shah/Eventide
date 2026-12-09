// Payments and their receipts (SRS 3.4). Only SQL lives here; the rules are
// in the Payment models and PaymentService.
const BaseRepository = require('./BaseRepository');
const PaymentFactory = require('../models/payments/PaymentFactory');

// Receipt files live in object storage; these rows only describe them.
const SELECT = `SELECT p.payment_id, p.payer_id, payer.full_name AS payer_name, payer.email AS payer_email,
       p.payment_type, p.registration_id, p.sponsorship_id, p.accommodation_request_id, p.amount, p.method, p.transaction_ref, p.status,
       p.rejection_reason, p.reviewed_by, p.reviewed_at, p.created_at,
       rc.file_name AS receipt_name, rc.mime_type AS receipt_type, rc.size_bytes AS receipt_size,
       reg.status AS registration_status, t.name AS team_name,
       sp.status AS sponsorship_status, spk.name AS package_name,
       aq.status AS accommodation_status, aq.room_type AS acc_room_type, to_char(aq.check_in, 'YYYY-MM-DD') AS acc_check_in,
       to_char(aq.check_out, 'YYYY-MM-DD') AS acc_check_out, aq.nights AS acc_nights, room.name AS acc_room_name,
       e.event_id, e.title AS event_title, e.organizer_id
  FROM payments p
  JOIN users payer ON payer.user_id = p.payer_id
  LEFT JOIN payment_receipts rc ON rc.payment_id = p.payment_id
  LEFT JOIN registrations reg ON reg.registration_id = p.registration_id
  LEFT JOIN teams t ON t.team_id = reg.team_id
  LEFT JOIN sponsorships sp ON sp.sponsorship_id = p.sponsorship_id
  LEFT JOIN sponsorship_packages spk ON spk.package_id = sp.package_id
  LEFT JOIN accommodation_requests aq ON aq.request_id = p.accommodation_request_id
  LEFT JOIN room_allocations ra ON ra.request_id = aq.request_id
  LEFT JOIN rooms room ON room.room_id = ra.room_id
  LEFT JOIN events e ON e.event_id = coalesce(reg.event_id, sp.event_id)`;

class PaymentRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'payments', idColumn: 'payment_id' });
  }

  mapRow(row) {
    return PaymentFactory.fromRow(row);
  }

  // lock: FOR UPDATE on the payment row, for verify / reject.
  async findById(paymentId, client = null, { lock = false } = {}) {
    const rows = await this.query(`${SELECT} WHERE p.payment_id = $1${lock ? ' FOR UPDATE OF p' : ''}`, [paymentId], client);
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  // FR-PAY-06: filters for the Admin (everything) and organizers (organizerId set).
  async list({ payerId = null, organizerId = null, status = null, type = null, eventId = null, from = null, to = null, limit = 50, offset = 0 } = {}, client = null) {
    const where = `($1::int IS NULL OR p.payer_id = $1)
      AND ($2::int IS NULL OR e.organizer_id = $2)
      AND ($3::payment_status IS NULL OR p.status = $3)
      AND ($4::payment_type IS NULL OR p.payment_type = $4)
      AND ($5::int IS NULL OR e.event_id = $5)
      AND ($6::date IS NULL OR p.created_at >= $6::date)
      AND ($7::date IS NULL OR p.created_at < $7::date + 1)`;
    const params = [payerId, organizerId, status, type, eventId, from, to];
    const rows = await this.query(`${SELECT} WHERE ${where} ORDER BY p.created_at DESC, p.payment_id DESC LIMIT $8 OFFSET $9`, [...params, limit, offset], client);
    const count = await this.query(
      `SELECT count(*)::int AS total FROM payments p
         LEFT JOIN registrations reg ON reg.registration_id = p.registration_id
         LEFT JOIN sponsorships sp ON sp.sponsorship_id = p.sponsorship_id
         LEFT JOIN events e ON e.event_id = coalesce(reg.event_id, sp.event_id)
        WHERE ${where}`,
      params,
      client
    );
    return { payments: rows.map((row) => this.mapRow(row)), total: count[0].total };
  }

  async create({ payerId, type, registrationId = null, sponsorshipId = null, accommodationRequestId = null, amount, method, transactionRef }, receipt, client) {
    const rows = await this.query(
      `INSERT INTO payments (payer_id, payment_type, registration_id, sponsorship_id, accommodation_request_id, amount, method, transaction_ref)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING payment_id`,
      [payerId, type, registrationId, sponsorshipId, accommodationRequestId, amount, method, transactionRef.trim()],
      client
    );
    const paymentId = rows[0].payment_id;
    if (receipt) {
      await this.query(
        'INSERT INTO payment_receipts (payment_id, storage_key, file_name, mime_type, size_bytes) VALUES ($1, $2, $3, $4, $5)',
        [paymentId, receipt.storageKey, receipt.fileName, receipt.mimeType, receipt.size],
        client
      );
    }
    return paymentId;
  }

  // Stores a review: verified, rejected (with reason) or refund due.
  async saveReview(payment, client = null) {
    await this.query(
      `UPDATE payments SET status = $1, rejection_reason = $2, reviewed_by = $3, reviewed_at = now() WHERE payment_id = $4`,
      [payment.status, payment.rejectionReason, payment.reviewedBy, payment.id],
      client
    );
  }

  async refExists(transactionRef, client = null) {
    const rows = await this.query('SELECT 1 FROM payments WHERE lower(btrim(transaction_ref)) = lower(btrim($1))', [transactionRef], client);
    return rows.length > 0;
  }

  // The payments of these registrations, newest first: Map<registrationId, Payment[]>.
  async forRegistrations(registrationIds, client = null) {
    if (!registrationIds.length) return new Map();
    const rows = await this.query(`${SELECT} WHERE p.registration_id = ANY($1::int[]) ORDER BY p.created_at DESC`, [registrationIds], client);
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row.registration_id)) map.set(row.registration_id, []);
      map.get(row.registration_id).push(this.mapRow(row));
    }
    return map;
  }

  // The payments of these sponsorships, newest first: Map<sponsorshipId, Payment[]>.
  async forSponsorships(sponsorshipIds, client = null) {
    if (!sponsorshipIds.length) return new Map();
    const rows = await this.query(`${SELECT} WHERE p.sponsorship_id = ANY($1::int[]) ORDER BY p.created_at DESC`, [sponsorshipIds], client);
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row.sponsorship_id)) map.set(row.sponsorship_id, []);
      map.get(row.sponsorship_id).push(this.mapRow(row));
    }
    return map;
  }

  // The payments of these stays, newest first: Map<requestId, Payment[]>.
  async forAccommodation(requestIds, client = null) {
    if (!requestIds.length) return new Map();
    const rows = await this.query(`${SELECT} WHERE p.accommodation_request_id = ANY($1::int[]) ORDER BY p.created_at DESC`, [requestIds], client);
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row.accommodation_request_id)) map.set(row.accommodation_request_id, []);
      map.get(row.accommodation_request_id).push(this.mapRow(row));
    }
    return map;
  }

  // Where the screenshot is stored; the bytes themselves are in the FileStore.
  async receiptOf(paymentId, client = null) {
    const rows = await this.query('SELECT storage_key, file_name, mime_type FROM payment_receipts WHERE payment_id = $1', [paymentId], client);
    return rows.length ? { storageKey: rows[0].storage_key, fileName: rows[0].file_name, mimeType: rows[0].mime_type } : null;
  }

  // Space all stored screenshots use together (the RECEIPT_MAX_TOTAL_MB cap).
  async receiptBytesUsed(client = null) {
    const rows = await this.query('SELECT coalesce(sum(size_bytes), 0)::bigint AS used FROM payment_receipts', [], client);
    return Number(rows[0].used);
  }
}

module.exports = PaymentRepository;
