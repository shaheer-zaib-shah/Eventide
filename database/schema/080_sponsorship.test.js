// Database guarantees for sponsorship (080_sponsorship.sql): the second line of
// defence behind SponsorshipService (SDS 4.4).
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

let organizerId;
let day = 0;

async function newUser(role) {
  const { rows } = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, company_name) VALUES ('Db Sponsor Test', $1, 'x', $2::user_role, $3) RETURNING user_id`,
    [`${unique('db.spn')}@test.pk`, role, role === 'sponsor' ? 'Nexa Tech' : null]
  );
  return rows[0].user_id;
}

async function newEvent(status = 'published') {
  day += 1;
  const d = `2034-05-${String(day).padStart(2, '0')}`;
  const { rows } = await pool.query(
    `INSERT INTO events (organizer_id, title, category, event_type, max_entries, fee, starts_at, ends_at, status)
     VALUES ($1, 'Db Sponsor Event', 'tech', 'individual', 50, 0, $2, $3, $4::event_status) RETURNING event_id`,
    [organizerId, `${d}T09:00+05:00`, `${d}T18:00+05:00`, status]
  );
  return rows[0].event_id;
}

const packageId = async (name) => (await pool.query('SELECT package_id FROM sponsorship_packages WHERE name = $1', [name])).rows[0].package_id;

const sponsor = (sponsorId, eventId, pkgId) =>
  pool.query(
    `INSERT INTO sponsorships (sponsor_id, event_id, package_id, price, benefits, terms_accepted_at)
     SELECT $1, $2, package_id, price, benefits, now() FROM sponsorship_packages WHERE package_id = $3 RETURNING sponsorship_id`,
    [sponsorId, eventId, pkgId]
  );

beforeAll(async () => {
  organizerId = await newUser('organizer');
});

describe('sponsorship_packages', () => {
  test('the five packages of FR-SPN-01 are seeded in order', async () => {
    const { rows } = await pool.query('SELECT name FROM sponsorship_packages ORDER BY rank');
    expect(rows.map((r) => r.name)).toEqual(['Title', 'Gold', 'Silver', 'Bronze', 'Media Partner']);
  });

  test('price, slots and benefits keep their ranges', async () => {
    const id = await packageId('Bronze');
    for (const [sql, constraint] of [
      ['UPDATE sponsorship_packages SET price = -1 WHERE package_id = $1', 'sponsorship_packages_price_range'],
      ['UPDATE sponsorship_packages SET max_sponsors = 0 WHERE package_id = $1', 'sponsorship_packages_slots_range'],
      ["UPDATE sponsorship_packages SET benefits = '{}' WHERE package_id = $1", 'sponsorship_packages_benefits_count'],
      ["UPDATE sponsorship_packages SET benefits = ARRAY['Logo', ''] WHERE package_id = $1", 'sponsorship_packages_benefits_not_blank'],
    ]) {
      expect((await errorFrom(sql, [id])).constraint).toBe(constraint);
    }
  });
});

describe('sponsorships', () => {
  test('a package cannot be sold beyond its slots for one event; another event has its own', async () => {
    const title = await packageId('Title'); // 1 slot
    const first = await newEvent();
    await sponsor(await newUser('sponsor'), first, title);
    const err = await errorFrom(
      `INSERT INTO sponsorships (sponsor_id, event_id, package_id, price, benefits, terms_accepted_at) VALUES ($1, $2, $3, 1, ARRAY['x1'], now())`,
      [await newUser('sponsor'), first, title]
    );
    expect(err.code).toBe('23505');
    expect(err.constraint).toBe('sponsorships_package_sold_out');
    await expect(sponsor(await newUser('sponsor'), await newEvent(), title)).resolves.toBeTruthy();
  });

  test('a cancelled sponsorship frees its slot', async () => {
    const title = await packageId('Title');
    const eventId = await newEvent();
    const { rows } = await sponsor(await newUser('sponsor'), eventId, title);
    await pool.query("UPDATE sponsorships SET status = 'cancelled', cancelled_at = now() WHERE sponsorship_id = $1", [rows[0].sponsorship_id]);
    await expect(sponsor(await newUser('sponsor'), eventId, title)).resolves.toBeTruthy();
  });

  test('only published or ongoing events take sponsors', async () => {
    const gold = await packageId('Gold');
    for (const status of ['draft', 'completed', 'cancelled']) {
      const err = await errorFrom(
        `INSERT INTO sponsorships (sponsor_id, event_id, package_id, price, benefits, terms_accepted_at) VALUES ($1, $2, $3, 1, ARRAY['x1'], now())`,
        [await newUser('sponsor'), await newEvent(status), gold]
      );
      expect(err.constraint).toBe('sponsorships_event_open');
    }
  });

  test('one live sponsorship per sponsor and event', async () => {
    const sponsorId = await newUser('sponsor');
    const eventId = await newEvent();
    await sponsor(sponsorId, eventId, await packageId('Silver'));
    const err = await sponsor(sponsorId, eventId, await packageId('Bronze')).catch((e) => e);
    expect(err.constraint).toBe('sponsorships_one_per_event');
  });

  test('deliverables only for an active sponsorship', async () => {
    const { rows } = await sponsor(await newUser('sponsor'), await newEvent(), await packageId('Silver'));
    const id = rows[0].sponsorship_id;
    const err = await errorFrom("INSERT INTO sponsorship_deliverables (sponsorship_id, position, description) VALUES ($1, 1, 'Logo')", [id]);
    expect(err.constraint).toBe('sponsorship_deliverables_active');
    await pool.query("UPDATE sponsorships SET status = 'active', activated_at = now() WHERE sponsorship_id = $1", [id]);
    await expect(pool.query("INSERT INTO sponsorship_deliverables (sponsorship_id, position, description) VALUES ($1, 1, 'Logo')", [id])).resolves.toBeTruthy();
  });

  test('cancelling the event cancels its sponsorships and a verified payment becomes refund due', async () => {
    const sponsorId = await newUser('sponsor');
    const eventId = await newEvent();
    const { rows } = await sponsor(sponsorId, eventId, await packageId('Gold'));
    const id = rows[0].sponsorship_id;
    await pool.query("UPDATE sponsorships SET status = 'active', activated_at = now() WHERE sponsorship_id = $1", [id]);
    const pay = await pool.query(
      `INSERT INTO payments (payer_id, payment_type, sponsorship_id, amount, method, transaction_ref, status)
       VALUES ($1, 'sponsorship', $2, 250000, 'bank_transfer', $3, 'verified') RETURNING payment_id`,
      [sponsorId, id, unique('DBSPN')]
    );
    await pool.query("UPDATE events SET status = 'cancelled' WHERE event_id = $1", [eventId]);
    expect((await pool.query('SELECT status FROM sponsorships WHERE sponsorship_id = $1', [id])).rows[0].status).toBe('cancelled');
    expect((await pool.query('SELECT status FROM payments WHERE payment_id = $1', [pay.rows[0].payment_id])).rows[0].status).toBe('refund_pending');
  });
});

describe('payments for sponsorships', () => {
  test('exactly one item column matches the payment type', async () => {
    const sponsorId = await newUser('sponsor');
    const { rows } = await sponsor(sponsorId, await newEvent(), await packageId('Bronze'));
    const err = await errorFrom(
      `INSERT INTO payments (payer_id, payment_type, registration_id, amount, method, transaction_ref) VALUES ($1, 'sponsorship', NULL, 1, 'jazzcash', $2)`,
      [sponsorId, unique('DBSPN')]
    );
    expect(err.constraint).toBe('payments_item_matches_type');
    await expect(
      pool.query(`INSERT INTO payments (payer_id, payment_type, sponsorship_id, amount, method, transaction_ref) VALUES ($1, 'sponsorship', $2, 1, 'jazzcash', $3)`, [
        sponsorId,
        rows[0].sponsorship_id,
        unique('DBSPN'),
      ])
    ).resolves.toBeTruthy();
    const second = await errorFrom(`INSERT INTO payments (payer_id, payment_type, sponsorship_id, amount, method, transaction_ref) VALUES ($1, 'sponsorship', $2, 1, 'jazzcash', $3)`, [
      sponsorId,
      rows[0].sponsorship_id,
      unique('DBSPN'),
    ]);
    expect(second.constraint).toBe('payments_sponsorship_one_pending');
  });
});
