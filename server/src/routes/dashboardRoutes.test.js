// Module 10 dashboards API on the Neon test branch: each role gets only its own
// dashboard, and its figures match the database.
const request = require('supertest');
const h = require('../../tests/helpers');

const { app, container } = h.buildTestApp();
const db = container.db;
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const LONG = 120000;
const tag = Date.now().toString(36);

let admin;
let organizer;
let otherOrganizer;
let judge;
let day;

afterAll(() => db.end());

beforeAll(async () => {
  admin = { token: await h.adminToken(app) };
  organizer = await h.staffAccount(app, admin.token, 'organizer', 'Sana Malik');
  otherOrganizer = await h.staffAccount(app, admin.token, 'organizer', 'Bilal Ahmed');
  judge = await h.staffAccount(app, admin.token, 'judge', 'Dr. Hina Noor');
  // A future day of its own, so rounds are "upcoming" and runs never share a venue slot.
  day = new Date(Date.UTC(2038, 0, 1) + (Math.floor(Date.now() / 1000) % 3000) * 86400000).toISOString().slice(0, 10);
}, LONG);

async function event(token, title) {
  const venue = await h.newVenue(app, admin.token);
  const created = await request(app)
    .post('/api/events')
    .set(auth(token))
    .send({ title, category: 'tech', type: 'individual', maxEntries: 40, fee: 0, paymentDetails: '', prizePool: 0, venueId: venue.id, startsAt: h.at(day, '10:00'), endsAt: h.at(day, '13:00') });
  if (created.status !== 201) throw new Error(`event failed: ${created.status} ${JSON.stringify(created.body)}`);
  await request(app).patch(`/api/events/${created.body.event.id}/status`).set(auth(token)).send({ status: 'published' });
  return created.body.event;
}

async function participantIn(eventId) {
  const data = h.participantData();
  const user = await h.signUp(app, data);
  const token = await h.login(app, data.email, data.password);
  const res = await request(app).post(`/api/events/${eventId}/registrations`).set(auth(token)).send({});
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { user, token };
}

const dashboard = (token) => request(app).get('/api/dashboard').set(auth(token));

test('a request without a token is refused', async () => {
  expect((await request(app).get('/api/dashboard')).status).toBe(401);
});

test('each role gets only its own widgets', async () => {
  const sponsorData = h.sponsorData();
  await h.signUp(app, sponsorData);
  const sponsorToken = await h.login(app, sponsorData.email, sponsorData.password);
  const participant = h.participantData();
  await h.signUp(app, participant);
  const participantToken = await h.login(app, participant.email, participant.password);

  const keys = async (token) => {
    const res = await dashboard(token);
    expect(res.status).toBe(200);
    return [res.body.dashboard.role, Object.keys(res.body.dashboard.widgets)];
  };
  expect(await keys(admin.token)).toEqual(['admin', ['adminSummary', 'liveEvents', 'notifications']]);
  expect(await keys(organizer.token)).toEqual(['organizer', ['organizerSummary', 'organizerEvents', 'notifications']]);
  expect(await keys(participantToken)).toEqual(['participant', ['participantSummary', 'upcomingRounds', 'myResults', 'notifications']]);
  expect(await keys(judge.token)).toEqual(['judge', ['judgeRounds', 'notifications']]);
  expect(await keys(sponsorToken)).toEqual(['sponsor', ['sponsorships', 'notifications']]);
}, LONG);

test('organizer: figures cover only their own events and match the database', async () => {
  const mine = await event(organizer.token, `Dash mine ${tag}`);
  const theirs = await event(otherOrganizer.token, `Dash theirs ${tag}`);
  await participantIn(mine.id);
  await participantIn(mine.id);
  await participantIn(theirs.id);

  const res = await dashboard(organizer.token);
  const { organizerSummary: s, organizerEvents: events } = res.body.dashboard.widgets;
  const titles = events.map((e) => e.title);
  expect(titles).toContain(`Dash mine ${tag}`);
  expect(titles).not.toContain(`Dash theirs ${tag}`);
  expect(events.find((e) => e.id === mine.id)).toMatchObject({ confirmed: 2, maxEntries: 40, entriesLeft: 38, status: 'published' });

  const { rows } = await db.query(
    `SELECT count(*)::int AS n FROM registrations r JOIN events e ON e.event_id = r.event_id
      WHERE e.organizer_id = $1 AND e.status <> 'cancelled' AND r.status = 'confirmed'`,
    [organizer.user.id]
  );
  expect(s.confirmedEntries).toBe(rows[0].n);
  const counts = await db.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE status = 'published')::int AS open FROM events WHERE organizer_id = $1`, [organizer.user.id]);
  expect(s.events).toBe(counts.rows[0].n);
  expect(s.open).toBe(counts.rows[0].open);
  expect(s.roundsWithoutJudge).toBeGreaterThanOrEqual(1); // the new event's "Main" round has no judge yet
}, 3 * LONG);

test('participant: places and upcoming rounds are their own', async () => {
  const ev = await event(organizer.token, `Dash rounds ${tag}`);
  const { token } = await participantIn(ev.id);
  const res = await dashboard(token);
  const w = res.body.dashboard.widgets;
  expect(w.participantSummary).toMatchObject({ confirmed: 1, pendingPayment: 0, stay: null, unreadChat: { messages: 0, chats: 0 } });
  expect(w.upcomingRounds).toHaveLength(1);
  expect(w.upcomingRounds[0]).toMatchObject({ status: 'confirmed', event: { id: ev.id, title: `Dash rounds ${tag}` }, round: { name: 'Main' } });
  expect(w.myResults).toEqual([]);
  expect(w.notifications).toEqual(expect.objectContaining({ unread: expect.any(Number), latest: expect.any(Array) }));
}, 2 * LONG);

test('judge: assigned rounds show entries and how many they scored', async () => {
  const ev = await event(organizer.token, `Dash judge ${tag}`);
  await participantIn(ev.id);
  const roundId = ev.rounds[0].id;
  const assigned = await request(app).post(`/api/rounds/${roundId}/judges`).set(auth(organizer.token)).send({ judgeId: judge.user.id });
  expect(assigned.status).toBe(201);
  const res = await dashboard(judge.token);
  const row = res.body.dashboard.widgets.judgeRounds.find((r) => r.round.id === roundId);
  expect(row).toMatchObject({ event: { title: `Dash judge ${tag}` }, entries: 1, scored: 0 });
}, 2 * LONG);

test('admin: accounts and live events match the database', async () => {
  const res = await dashboard(admin.token);
  const s = res.body.dashboard.widgets.adminSummary;
  const { rows } = await db.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE role = 'participant')::int AS p FROM users WHERE is_active`);
  expect(s.accounts).toBe(rows[0].n);
  expect(s.accountsByRole.find((r) => r.role === 'participant').count).toBe(rows[0].p);
  const live = await db.query(`SELECT count(*)::int AS n FROM events WHERE status IN ('published', 'ongoing')`);
  expect(s.eventsLive).toBe(live.rows[0].n);
  expect(s.hostelTonight.places).toBeGreaterThan(0);
}, LONG);
