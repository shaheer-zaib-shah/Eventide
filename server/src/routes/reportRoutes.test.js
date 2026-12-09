// Module 9 reports API on the Neon test branch (FR-RPT-01..05).
const request = require('supertest');
const h = require('../../tests/helpers');

const { app, container } = h.buildTestApp();
const db = container.db;
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const LONG = 120000;

let admin;
let organizer;
let otherOrganizer;
let day;
const tag = Date.now().toString(36);

afterAll(() => db.end());

// Each run uses its own day, so figures from earlier runs never mix in.
beforeAll(async () => {
  admin = { token: await h.adminToken(app) };
  organizer = await h.staffAccount(app, admin.token, 'organizer', 'Sana Malik');
  otherOrganizer = await h.staffAccount(app, admin.token, 'organizer', 'Bilal Ahmed');
  day = new Date(Date.UTC(2036, 0, 1) + (Math.floor(Date.now() / 1000) % 3000) * 86400000).toISOString().slice(0, 10);
}, LONG);

async function event(token, title, venueId, from = '10:00', to = '13:00') {
  const created = await request(app)
    .post('/api/events')
    .set(auth(token))
    .send({ title, category: 'tech', type: 'individual', maxEntries: 40, fee: 0, paymentDetails: '', prizePool: 0, venueId, startsAt: h.at(day, from), endsAt: h.at(day, to) });
  if (created.status !== 201) throw new Error(`event failed: ${created.status} ${JSON.stringify(created.body)}`);
  await request(app).patch(`/api/events/${created.body.event.id}/status`).set(auth(token)).send({ status: 'published' });
  return created.body.event;
}

async function confirmIn(eventId, university = 'NUST') {
  const data = h.participantData({ university });
  await h.signUp(app, data);
  const token = await h.login(app, data.email, data.password);
  const res = await request(app).post(`/api/events/${eventId}/registrations`).set(auth(token)).send({});
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
}

const report = (who, type, query = `from=${day}&to=${day}`) => request(app).get(`/api/reports/${type}?${query}`).set(auth(who.token));

test('venue utilisation: one 3-hour booking is 25% of the day (FR-RPT-02)', async () => {
  const venue = await h.newVenue(app, admin.token);
  await event(organizer.token, `Util ${tag}`, venue.id, '10:00', '13:00');
  const res = await report(organizer, 'venues');
  expect(res.status).toBe(200);
  const row = res.body.report.tables[0].rows.find((r) => r.venue === venue.name);
  expect(row).toEqual({ venue: venue.name, day, booked_minutes: 180, utilisation_pct: 25 });
}, LONG);

test('participation counts confirmed registrations; an organizer sees and exports only their own events (FR-RPT-01, FR-RPT-05)', async () => {
  const mine = await event(organizer.token, `Mine ${tag}`, (await h.newVenue(app, admin.token)).id);
  const theirs = await event(otherOrganizer.token, `Theirs ${tag}`, (await h.newVenue(app, admin.token)).id);
  await confirmIn(mine.id, 'NUST');
  await confirmIn(mine.id, 'FAST');
  await confirmIn(theirs.id);

  const own = await report(organizer, 'participation');
  const titles = own.body.report.tables[0].rows.map((r) => r.title);
  expect(titles).toContain(`Mine ${tag}`);
  expect(titles).not.toContain(`Theirs ${tag}`);
  expect(own.body.report.tables[0].rows.find((r) => r.title === `Mine ${tag}`)).toMatchObject({ registrations: 2, participants: 2 });

  const all = await report(admin, 'participation');
  const confirmed = await db.query(
    `SELECT count(*)::int AS n FROM registrations r JOIN events e ON e.event_id = r.event_id
      WHERE r.status = 'confirmed' AND e.status <> 'draft' AND (e.starts_at AT TIME ZONE 'Asia/Karachi')::date = $1::date`,
    [day]
  );
  expect(all.body.report.totals.find((t) => t.label === 'Confirmed registrations').value).toBe(confirmed.rows[0].n);

  const csv = await report(organizer, 'participation', `from=${day}&to=${day}&format=csv`);
  expect(csv.status).toBe(200);
  expect(csv.headers['content-type']).toMatch(/text\/csv/);
  expect(csv.headers['content-disposition']).toContain(`eventide-participation-${day}_to_${day}.csv`);
  expect(csv.text).toContain(`Mine ${tag}`);
  expect(csv.text).not.toContain(`Theirs ${tag}`);
}, 3 * LONG);

test('revenue: the verified total equals the verified payments in the database (FR-RPT-03)', async () => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  const res = await report(admin, 'revenue', `from=${today}&to=${today}`);
  const { rows } = await db.query(
    `SELECT coalesce(sum(amount), 0)::float AS total FROM payments
      WHERE status = 'verified' AND (created_at AT TIME ZONE 'Asia/Karachi')::date = $1::date`,
    [today]
  );
  expect(res.body.report.totals.find((t) => t.label === 'Verified').value).toBe(rows[0].total);
}, LONG);

test('occupancy is the Admin\'s; results are listed; others are refused', async () => {
  expect((await report(organizer, 'occupancy')).status).toBe(403);
  expect((await report(admin, 'occupancy')).status).toBe(200);
  expect((await report(admin, 'results')).body.report.tables[0].key).toBe('winners');
  expect((await report(admin, 'salaries')).status).toBe(400);
  expect((await report(admin, 'results', 'from=2036-02-30')).status).toBe(400);

  const data = h.participantData();
  await h.signUp(app, data);
  const participantToken = await h.login(app, data.email, data.password);
  expect((await request(app).get('/api/reports/results').set(auth(participantToken))).status).toBe(403);
}, LONG);
