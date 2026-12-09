// Module 7 API: the live stream and notifications (FR-LIVE-01..04).
const http = require('http');
const request = require('supertest');
const h = require('../../tests/helpers');

const { app, container } = h.buildTestApp();
const db = container.db;
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);

let server;
let base;
let admin;
let organizer;
let judge;
let venue;

beforeAll(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = { token: await h.adminToken(app) };
  organizer = await h.staffAccount(app, admin.token, 'organizer', 'Sana Malik');
  judge = await h.staffAccount(app, admin.token, 'judge', 'Dr. Imran Qureshi');
  venue = await h.newVenue(app, admin.token, { capacity: 500 });
});

afterAll(async () => {
  container.helpers.liveHub.close();
  await new Promise((resolve) => server.close(resolve));
  await db.end();
});

async function participant(fullName = 'Ali Raza') {
  const user = await h.signUp(app, h.participantData({ fullName }));
  const token = container.helpers.tokenService.issue({ getId: () => user.id, getRole: () => 'participant' });
  return { ...user, token };
}

let dayCount = 0;
async function newEvent({ fee = 0, status = 'published' } = {}) {
  dayCount += 1;
  const day = new Date(Date.UTC(2033, 6, 1) + dayCount * 86400000).toISOString().slice(0, 10);
  const created = await request(app)
    .post('/api/events')
    .set(auth(organizer.token))
    .send({ title: 'Live Hackathon', category: 'tech', type: 'individual', maxEntries: 20, fee, prizePool: 0, venueId: venue.id, startsAt: h.at(day, '09:00'), endsAt: h.at(day, '17:00'), paymentDetails: fee ? 'Bank: Meezan, Acct 0123' : undefined });
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  const event = created.body.event;
  if (status !== 'draft') await request(app).patch(`/api/events/${event.id}/status`).set(auth(organizer.token)).send({ status: 'published' });
  return { ...event, day };
}
const register = (who, eventId) => request(app).post(`/api/events/${eventId}/registrations`).set(auth(who.token)).send({});
const streamToken = async (who) => (await request(app).post('/api/live/token').set(auth(who.token))).body.token;

// Opens /api/live and collects frames until `until(text)` is true or the time runs out.
function listen(token, channels) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${base}/api/live?token=${encodeURIComponent(token)}&channels=${encodeURIComponent(channels)}`, (res) => {
      let text = '';
      const waiters = [];
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        text += chunk;
        waiters.forEach((w) => w());
      });
      const stream = {
        status: res.statusCode,
        headers: res.headers,
        get text() {
          return text;
        },
        waitFor(pattern, ms = 10000) {
          return new Promise((ok, fail) => {
            const check = () => pattern.test(text) && (clearTimeout(timer), ok(text));
            const timer = setTimeout(() => fail(new Error(`no ${pattern} in: ${text}`)), ms);
            waiters.push(check);
            check();
          });
        },
        close: () => req.destroy(),
      };
      resolve(stream);
    });
    req.on('error', reject);
  });
}

describe('opening the stream (SDS 3.4)', () => {
  test('a stream token is needed; a login token, no token or a bad channel are refused', async () => {
    expect((await request(app).post('/api/live/token')).status).toBe(401);
    const p = await participant();
    const token = await streamToken(p);
    expect(token).toEqual(expect.any(String));
    expect((await request(app).get('/api/live?channels=event:1')).status).toBe(401);
    expect((await request(app).get(`/api/live?token=${p.token}&channels=event:1`)).status).toBe(401); // a login token is not a stream token
    expect((await request(app).get('/api/notifications').set(auth(token))).status).toBe(401); // and the other way round
    expect((await request(app).get(`/api/live?token=${token}&channels=payments:1`)).status).toBe(400);
    expect((await request(app).get(`/api/live?token=${token}&channels=user:${p.id + 1}`)).status).toBe(403);
    const event = await newEvent();
    const chat = await request(app).get(`/api/live?token=${token}&channels=chat:${event.id}`);
    expect(chat.status).toBe(403);
    expect(chat.body.error.message).toBe('You can chat only in events you are confirmed in.');
  }, 120000);

  test('a registration in another browser pushes new seats (FR-LIVE-02)', async () => {
    const event = await newEvent();
    const watcher = await participant('Watcher');
    const stream = await listen(await streamToken(watcher), `event:${event.id}`);
    expect(stream.status).toBe(200);
    expect(stream.headers['content-type']).toMatch('text/event-stream');
    await stream.waitFor(/event: ready/);
    await register(await participant('Booker'), event.id);
    await stream.waitFor(/event: seats\ndata: \{"channel":"event:\d+","eventId":\d+\}/);
    stream.close();
  }, 120000);
});

describe('notifications (FR-LIVE-03)', () => {
  test('verifying a payment notifies the payer live; mark read clears the count', async () => {
    const event = await newEvent({ fee: 500 });
    const payer = await participant('Paying Pervez');
    const reg = await register(payer, event.id);
    const stream = await listen(await streamToken(payer), `user:${payer.id}`);
    await stream.waitFor(/event: ready/);
    const paid = await request(app)
      .post('/api/payments')
      .set(auth(payer.token))
      .field('registrationId', String(reg.body.registration.id))
      .field('method', 'bank_transfer')
      .field('transactionRef', `LIVE-${Date.now()}`)
      .attach('receipt', PNG, { filename: 'slip.png', contentType: 'image/png' });
    expect(paid.status).toBe(201);
    const organizerBell = await request(app).get('/api/notifications').set(auth(organizer.token));
    expect(organizerBell.body.notifications[0]).toMatchObject({ kind: 'payment_submitted', title: 'New payment to verify', link: '/organizer/payments' });

    expect((await request(app).patch(`/api/payments/${paid.body.payment.id}/verify`).set(auth(organizer.token))).status).toBe(200);
    await stream.waitFor(/event: notification/);
    stream.close();
    const bell = await request(app).get('/api/notifications').set(auth(payer.token));
    expect(bell.body.unread).toBe(1);
    expect(bell.body.notifications[0]).toMatchObject({ kind: 'payment_verified', title: 'Payment verified', read: false, link: '/participant/registrations' });
    expect(bell.body.notifications[0].body).toContain('Live Hackathon');

    const read = await request(app).post(`/api/notifications/${bell.body.notifications[0].id}/read`).set(auth(payer.token));
    expect(read.body.unread).toBe(0);
    expect((await request(app).post(`/api/notifications/${bell.body.notifications[0].id}/read`).set(auth(organizer.token))).status).toBe(404);
  }, 120000);

  test('rejecting a payment tells the payer why', async () => {
    const event = await newEvent({ fee: 300 });
    const payer = await participant('Rejected Rubab');
    const reg = await register(payer, event.id);
    const paid = await request(app)
      .post('/api/payments')
      .set(auth(payer.token))
      .field('registrationId', String(reg.body.registration.id))
      .field('method', 'bank_transfer')
      .field('transactionRef', `REJ-${Date.now()}`)
      .attach('receipt', PNG, { filename: 'slip.png', contentType: 'image/png' });
    await request(app).patch(`/api/payments/${paid.body.payment.id}/reject`).set(auth(organizer.token)).send({ reason: 'Amount does not match' });
    const bell = await request(app).get('/api/notifications').set(auth(payer.token));
    expect(bell.body.notifications[0]).toMatchObject({ kind: 'payment_rejected', title: 'Payment rejected' });
    expect(bell.body.notifications[0].body).toContain('Amount does not match');
  }, 120000);

  test('free registration confirmed; seat hold expired; schedule change; mark all read', async () => {
    const free = await newEvent();
    const ali = await participant('Ali Raza');
    await register(ali, free.id);
    let bell = (await request(app).get('/api/notifications').set(auth(ali.token))).body;
    expect(bell.notifications[0]).toMatchObject({ kind: 'registration_confirmed', title: 'Registration confirmed' });

    const round = free.rounds[0];
    const moved = await request(app)
      .patch(`/api/events/${free.id}/rounds/${round.id}`)
      .set(auth(organizer.token))
      .send({ startsAt: h.at(free.day, '10:00'), endsAt: h.at(free.day, '12:00') });
    expect(moved.status).toBe(200);
    bell = (await request(app).get('/api/notifications').set(auth(ali.token))).body;
    expect(bell.notifications[0]).toMatchObject({ kind: 'schedule_changed', title: 'Schedule changed: Live Hackathon' });

    const paid = await newEvent({ fee: 200 });
    const late = await participant('Late Laila');
    const reg = await register(late, paid.id);
    await db.query(`UPDATE registrations SET hold_expires_at = now() - interval '1 minute' WHERE registration_id = $1`, [reg.body.registration.id]);
    const expired = await container.services.registrationService.expireHolds();
    expect(expired.find((e) => e.eventId === paid.id)).toMatchObject({ expired: 1 });
    const lateBell = (await request(app).get('/api/notifications').set(auth(late.token))).body;
    expect(lateBell.notifications[0]).toMatchObject({ kind: 'registration_expired', title: 'Registration expired' });

    const all = await request(app).post('/api/notifications/read-all').set(auth(ali.token));
    expect(all.body.unread).toBe(0);
  }, 120000);
});

describe('live leaderboard and chat (FR-LIVE-01, FR-CHAT-03)', () => {
  test('a saved score reaches an open leaderboard; publishing notifies participants', async () => {
    const event = await newEvent();
    const roundId = event.rounds[0].id;
    await request(app).put(`/api/events/${event.id}/rounds/${roundId}/criteria`).set(auth(organizer.token)).send({ criteria: [{ name: 'Idea', maxMarks: 10, weight: 100 }] });
    const ali = await participant('Ali Raza');
    const reg = await register(ali, event.id);
    await request(app).post(`/api/rounds/${roundId}/judges`).set(auth(organizer.token)).send({ judgeId: judge.user.id });
    await request(app).patch(`/api/events/${event.id}/status`).set(auth(organizer.token)).send({ status: 'ongoing' });
    const criterionId = (await request(app).get(`/api/events/${event.id}`).set(auth(organizer.token))).body.event.rounds[0].criteria[0].id;

    const stream = await listen(await streamToken(ali), `leaderboard:${roundId},chat:${event.id}`);
    await stream.waitFor(/event: ready/);
    const saved = await request(app).put(`/api/rounds/${roundId}/scores/${reg.body.registration.id}`).set(auth(judge.token)).send({ marks: { [criterionId]: 8 } });
    expect(saved.status).toBe(200);
    await stream.waitFor(/event: leaderboard/);

    await request(app).post(`/api/events/${event.id}/chat`).set(auth(organizer.token)).send({ body: 'Round 1 starts now' });
    await stream.waitFor(/event: chat\ndata: \{"channel":"chat:\d+","eventId":\d+,"messageId":\d+\}/);
    stream.close();

    expect((await request(app).post(`/api/rounds/${roundId}/publish`).set(auth(organizer.token))).status).toBe(200);
    const bell = (await request(app).get('/api/notifications').set(auth(ali.token))).body;
    expect(bell.notifications[0]).toMatchObject({ kind: 'results_published', title: 'Results published: Live Hackathon', link: `/leaderboards?round=${roundId}` });
  }, 120000);
});
