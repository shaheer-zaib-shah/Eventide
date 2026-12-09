// Database guarantees for payments (040_payments.sql): the second line of
// defence behind PaymentService (SDS 4.4).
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
  const extra = role === 'participant' ? ['female', 'Bahria University', '0300-1234567'] : [null, null, null];
  const { rows } = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, gender, university, phone)
     VALUES ('Db Payer', $1, 'x', $2, $3, $4, $5) RETURNING user_id`,
    [`${unique('db.pay')}@test.pk`, role, ...extra]
  );
  return rows[0].user_id;
}

let eventId;

beforeAll(async () => {
  const organizerId = await newUser('organizer');
  const { rows } = await pool.query(
    `INSERT INTO events (organizer_id, title, category, event_type, max_entries, fee, starts_at, ends_at)
     VALUES ($1, 'Db Payment Event', 'tech', 'individual', 50, 900, '2031-07-01T09:00+05:00', '2031-07-01T17:00+05:00')
     RETURNING event_id`,
    [organizerId]
  );
  eventId = rows[0].event_id;
});

async function pendingRegistration(holdEndsIn = "interval '2 days'") {
  const userId = await newUser();
  const { rows } = await pool.query(
    `INSERT INTO registrations (event_id, user_id, status, seat_count, hold_expires_at)
     VALUES ($1, $2, 'pending_payment', 1, now() + ${holdEndsIn}) RETURNING registration_id`,
    [eventId, userId]
  );
  await pool.query('INSERT INTO registration_members (registration_id, event_id, user_id, is_leader) VALUES ($1, $2, $3, TRUE)', [rows[0].registration_id, eventId, userId]);
  return { userId, registrationId: rows[0].registration_id };
}

async function payment({ userId, registrationId }, { status = 'pending', ref = unique('REF'), reason = null } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO payments (payer_id, payment_type, registration_id, amount, method, transaction_ref, status, rejection_reason)
     VALUES ($1, 'registration', $2, 900, 'jazzcash', $3, $4, $5) RETURNING payment_id`,
    [userId, registrationId, ref, status, reason]
  );
  return rows[0].payment_id;
}

test('transaction references are unique ignoring case and spaces (payments_ref_key)', async () => {
  const ref = unique('ABC');
  await payment(await pendingRegistration(), { ref });
  const err = await errorFrom(
    `INSERT INTO payments (payer_id, payment_type, registration_id, amount, method, transaction_ref)
     SELECT payer_id, 'registration', registration_id, 1, 'easypaisa', $1 FROM payments WHERE transaction_ref = $2`,
    [` ${ref.toLowerCase()} `, ref]
  );
  expect(err?.constraint).toBe('payments_ref_key');
});

test('one verified and one pending payment per registration; a rejection needs a reason', async () => {
  const reg = await pendingRegistration();
  await payment(reg, { status: 'verified' });
  expect((await errorFrom("INSERT INTO payments (payer_id, payment_type, registration_id, amount, method, transaction_ref, status) VALUES ($1, 'registration', $2, 900, 'jazzcash', $3, 'verified')", [reg.userId, reg.registrationId, unique('R')])).constraint).toBe('payments_one_verified');
  await payment(reg);
  expect((await errorFrom("INSERT INTO payments (payer_id, payment_type, registration_id, amount, method, transaction_ref) VALUES ($1, 'registration', $2, 900, 'jazzcash', $3)", [reg.userId, reg.registrationId, unique('R')])).constraint).toBe('payments_one_pending');
  expect((await errorFrom("INSERT INTO payments (payer_id, payment_type, registration_id, amount, method, transaction_ref, status) VALUES ($1, 'registration', $2, 900, 'jazzcash', $3, 'rejected')", [reg.userId, reg.registrationId, unique('R')])).constraint).toBe('payments_reason_when_rejected');
  expect((await errorFrom("INSERT INTO payments (payer_id, payment_type, registration_id, amount, method, transaction_ref) VALUES ($1, 'registration', $2, -1, 'jazzcash', $3)", [reg.userId, reg.registrationId, unique('R')])).constraint).toBe('payments_amount_range');
});

test('receipts: only JPG, PNG or PDF, 1 byte to 2 MB, one row per stored file', async () => {
  const id = await payment(await pendingRegistration());
  const key = `receipts/${unique('k')}.png`;
  const insert = (paymentId, type, size, storageKey = key) =>
    errorFrom('INSERT INTO payment_receipts (payment_id, storage_key, file_name, mime_type, size_bytes) VALUES ($1, $2, $3, $4, $5)', [paymentId, storageKey, 'r', type, size]);
  expect((await insert(id, 'application/x-msdownload', 3)).constraint).toBe('payment_receipts_type');
  expect((await insert(id, 'image/png', 3 * 1024 * 1024)).constraint).toBe('payment_receipts_size');
  expect(await insert(id, 'image/png', 3)).toBeNull();
  const other = await payment(await pendingRegistration());
  expect((await insert(other, 'image/png', 3)).constraint).toBe('payment_receipts_key');
});

test('cancelling a registration turns its verified payment into REFUND_PENDING', async () => {
  const reg = await pendingRegistration();
  const id = await payment(reg, { status: 'verified' });
  await pool.query("UPDATE registrations SET status = 'confirmed', hold_expires_at = NULL WHERE registration_id = $1", [reg.registrationId]);
  await pool.query("UPDATE registrations SET status = 'cancelled', cancelled_at = now() WHERE registration_id = $1", [reg.registrationId]);
  const { rows } = await pool.query('SELECT status FROM payments WHERE payment_id = $1', [id]);
  expect(rows[0].status).toBe('refund_pending');
});

test('fn_expire_holds skips a registration whose payment awaits verification', async () => {
  const waiting = await pendingRegistration("- interval '1 minute'");
  await payment(waiting);
  const unpaid = await pendingRegistration("- interval '1 minute'");
  await pool.query('SELECT * FROM fn_expire_holds()');
  const { rows } = await pool.query('SELECT registration_id, status FROM registrations WHERE registration_id = ANY($1) ORDER BY registration_id', [[waiting.registrationId, unpaid.registrationId]]);
  expect(rows.map((r) => r.status)).toEqual(['pending_payment', 'expired']);
});

