// Module 8 API on the Neon test branch: packages, contract, payment, deliverables.
const request = require('supertest');
const h = require('../../tests/helpers');

const { app, container } = h.buildTestApp();
const db = container.db;
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
const LONG = 120000;

let admin;
let organizer;
let otherOrganizer;
let venue;
let refCount = 0;
const ref = () => `SPN-${Date.now().toString(36)}-${(refCount += 1)}`;

afterAll(() => db.end());

beforeAll(async () => {
  admin = { token: await h.adminToken(app) };
  organizer = await h.staffAccount(app, admin.token, 'organizer', 'Sana Malik');
  otherOrganizer = await h.staffAccount(app, admin.token, 'organizer', 'Bilal Ahmed');
  venue = await h.newVenue(app, admin.token);
}, LONG);

async function sponsor(company = 'Nexa Tech') {
  const user = await h.signUp(app, h.sponsorData({ companyName: company }));
  const token = container.helpers.tokenService.issue({ getId: () => user.id, getRole: () => 'sponsor' });
  return { ...user, token };
}

let dayCount = 0;
async function publishedEvent(token = organizer.token) {
  dayCount += 1;
  const day = new Date(Date.UTC(2031, 2, 1) + dayCount * 86400000).toISOString().slice(0, 10);
  const created = await request(app)
    .post('/api/events')
    .set(auth(token))
    .send({
      title: 'Sponsorship Test Event',
      category: 'tech',
      type: 'individual',
      maxEntries: 20,
      fee: 0,
      paymentDetails: 'Meezan Bank 0101-2233445566 (Sana Malik)',
      prizePool: 0,
      venueId: venue.id,
      startsAt: `${day}T10:00:00+05:00`,
      endsAt: `${day}T12:00:00+05:00`,
    });
  if (created.status !== 201) throw new Error(`event failed: ${created.status} ${JSON.stringify(created.body)}`);
  const pub = await request(app).patch(`/api/events/${created.body.event.id}/status`).set(auth(token)).send({ status: 'published' });
  if (pub.status !== 200) throw new Error(`publish failed: ${pub.status} ${JSON.stringify(pub.body)}`);
  return created.body.event;
}

async function packageNamed(name, eventId) {
  const res = await request(app).get(`/api/sponsorship-packages${eventId ? `?eventId=${eventId}` : ''}`).set(auth(admin.token));
  return res.body.packages.find((p) => p.name === name);
}

const choose = (who, eventId, packageId, acceptTerms = true) => request(app).post('/api/sponsorships').set(auth(who.token)).send({ eventId, packageId, acceptTerms });

function pay(who, sponsorshipId) {
  return request(app)
    .post('/api/payments')
    .set(auth(who.token))
    .field('sponsorshipId', String(sponsorshipId))
    .field('method', 'bank_transfer')
    .field('transactionRef', ref())
    .attach('receipt', PNG, { filename: 'slip.png', contentType: 'image/png' });
}

// A sponsor with a verified Gold sponsorship of a new event.
async function activeGold() {
  const event = await publishedEvent();
  const s = await sponsor();
  const gold = await packageNamed('Gold', event.id);
  const chosen = await choose(s, event.id, gold.id);
  const paid = await pay(s, chosen.body.sponsorship.id);
  const verified = await request(app).patch(`/api/payments/${paid.body.payment.id}/verify`).set(auth(organizer.token));
  return { event, s, sponsorship: chosen.body.sponsorship, payment: paid.body.payment, verified };
}

describe('packages (FR-SPN-01)', () => {
  test('five packages with price, benefits and slots left for an event; login needed', async () => {
    const event = await publishedEvent();
    const res = await request(app).get(`/api/sponsorship-packages?eventId=${event.id}`).set(auth(organizer.token));
    expect(res.status).toBe(200);
    expect(res.body.packages.map((p) => p.name)).toEqual(['Title', 'Gold', 'Silver', 'Bronze', 'Media Partner']);
    expect(res.body.packages[0]).toMatchObject({ maxSponsors: 1, slotsLeft: 1, soldOut: false });
    expect(res.body.packages[1].benefits.length).toBeGreaterThan(0);
    expect((await request(app).get('/api/sponsorship-packages')).status).toBe(401);
  }, LONG);

  test('Admin edits the Gold price -> the new price is shown; others are refused; bad values 400', async () => {
    const gold = await packageNamed('Gold');
    try {
      const res = await request(app).patch(`/api/sponsorship-packages/${gold.id}`).set(auth(admin.token)).send({ price: 275000 });
      expect(res.status).toBe(200);
      expect((await packageNamed('Gold')).price).toBe(275000);
      expect((await request(app).patch(`/api/sponsorship-packages/${gold.id}`).set(auth(organizer.token)).send({ price: 1 })).status).toBe(403);
      const bad = await request(app).patch(`/api/sponsorship-packages/${gold.id}`).set(auth(admin.token)).send({ benefits: ['Logo', 'logo'] });
      expect(bad.status).toBe(400);
      expect(bad.body.error.details.field).toBe('benefits');
      expect((await request(app).patch(`/api/sponsorship-packages/${gold.id}`).set(auth(admin.token)).send({})).status).toBe(400);
    } finally {
      await request(app).patch(`/api/sponsorship-packages/${gold.id}`).set(auth(admin.token)).send({ price: gold.price });
    }
  }, LONG);
});

describe('choosing a package (FR-SPN-02, UC-15)', () => {
  test('terms not accepted -> 400', async () => {
    const event = await publishedEvent();
    const s = await sponsor();
    const res = await choose(s, event.id, (await packageNamed('Silver')).id, false);
    expect(res.status).toBe(400);
    expect(res.body.error.details.field).toBe('acceptTerms');
  }, LONG);

  test('Title already sold (1 slot) -> 409 "Package sold out"; another event still has it', async () => {
    const event = await publishedEvent();
    const title = await packageNamed('Title');
    expect((await choose(await sponsor('First Co'), event.id, title.id)).status).toBe(201);
    const second = await choose(await sponsor('Second Co'), event.id, title.id);
    expect(second.status).toBe(409);
    expect(second.body.error.message).toBe('Package sold out');
    expect((await packageNamed('Title', event.id)).soldOut).toBe(true);
    expect((await choose(await sponsor('Third Co'), (await publishedEvent()).id, title.id)).status).toBe(201);
  }, LONG);

  test('two sponsors racing for the last Title slot: exactly one gets it', async () => {
    const event = await publishedEvent();
    const title = await packageNamed('Title');
    const [a, b] = await Promise.all([sponsor('Race A'), sponsor('Race B')]);
    const results = await Promise.all([choose(a, event.id, title.id), choose(b, event.id, title.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  }, LONG);

  test('PENDING_PAYMENT with the acceptance time recorded; one per event; withdraw, then choose again', async () => {
    const event = await publishedEvent();
    const s = await sponsor();
    const res = await choose(s, event.id, (await packageNamed('Silver')).id);
    expect(res.status).toBe(201);
    expect(res.body.sponsorship).toMatchObject({ status: 'pending_payment', package: { name: 'Silver' }, deliverables: [] });
    expect(Math.abs(new Date(res.body.sponsorship.termsAcceptedAt) - Date.now())).toBeLessThan(5 * 60 * 1000);
    expect((await choose(s, event.id, (await packageNamed('Bronze')).id)).status).toBe(409);
    const cancelled = await request(app).post(`/api/sponsorships/${res.body.sponsorship.id}/cancel`).set(auth(s.token));
    expect(cancelled.body.sponsorship.status).toBe('cancelled');
    expect((await choose(s, event.id, (await packageNamed('Bronze')).id)).status).toBe(201);
  }, LONG);

  test('draft event -> 404; a participant -> 403; a free Media Partner package is active at once', async () => {
    const draft = await request(app)
      .post('/api/events')
      .set(auth(organizer.token))
      .send({ title: 'Draft Sponsor Event', category: 'tech', type: 'individual', maxEntries: 5, fee: 0, prizePool: 0, venueId: venue.id, startsAt: '2031-09-01T10:00:00+05:00', endsAt: '2031-09-01T12:00:00+05:00' });
    const s = await sponsor();
    const media = await packageNamed('Media Partner');
    expect((await choose(s, draft.body.event.id, media.id)).status).toBe(404);
    const p = await h.signUp(app, h.participantData());
    const pTok = container.helpers.tokenService.issue({ getId: () => p.id, getRole: () => 'participant' });
    expect((await request(app).post('/api/sponsorships').set(auth(pTok)).send({ eventId: 1, packageId: media.id, acceptTerms: true })).status).toBe(403);

    const event = await publishedEvent();
    const free = await choose(s, event.id, media.id);
    expect(free.status).toBe(201);
    expect(free.body.sponsorship.status).toBe('active');
    expect(free.body.sponsorship.deliverables.map((d) => d.description)).toEqual(media.benefits);
  }, LONG);
});

describe('paying and verifying (FR-SPN-03, UC-06, UC-07)', () => {
  test('pay the accepted price; the organizer verifies -> ACTIVE with its deliverables listed', async () => {
    const event = await publishedEvent();
    const s = await sponsor();
    const gold = await packageNamed('Gold', event.id);
    const chosen = await choose(s, event.id, gold.id);
    const quote = await request(app).get(`/api/sponsorships/${chosen.body.sponsorship.id}/payment`).set(auth(s.token));
    expect(quote.body).toMatchObject({ amount: gold.price, payTo: { paymentDetails: 'Meezan Bank 0101-2233445566 (Sana Malik)' }, payments: [] });

    const paid = await pay(s, chosen.body.sponsorship.id);
    expect(paid.status).toBe(201);
    expect(paid.body.payment).toMatchObject({ type: 'sponsorship', amount: gold.price, status: 'pending', sponsorship: { packageName: 'Gold', eventId: event.id } });

    const queue = await request(app).get('/api/payments?status=pending&type=sponsorship').set(auth(organizer.token));
    expect(queue.body.payments.map((p) => p.id)).toContain(paid.body.payment.id);
    // Another event's organizer cannot even see it (as for registrations): 404.
    expect((await request(app).patch(`/api/payments/${paid.body.payment.id}/verify`).set(auth(otherOrganizer.token))).status).toBe(404);

    const verified = await request(app).patch(`/api/payments/${paid.body.payment.id}/verify`).set(auth(organizer.token));
    expect(verified.status).toBe(200);
    expect(verified.body.outcome).toBe('activated');
    const mine = await request(app).get('/api/sponsorships/mine').set(auth(s.token));
    const active = mine.body.sponsorships.find((x) => x.id === chosen.body.sponsorship.id);
    expect(active.status).toBe('active');
    expect(active.deliverables.map((d) => [d.description, d.status])).toEqual(gold.benefits.map((b) => [b, 'pending']));
    expect((await pay(s, chosen.body.sponsorship.id)).status).toBe(409);

    const notes = await request(app).get('/api/notifications').set(auth(s.token));
    expect(notes.body.notifications[0]).toMatchObject({ kind: 'sponsorship_activated', link: '/sponsor/deliverables' });
  }, LONG);

  test("another sponsor cannot pay for or see someone's sponsorship; both item IDs at once -> 400", async () => {
    const event = await publishedEvent();
    const s = await sponsor();
    const chosen = await choose(s, event.id, (await packageNamed('Bronze')).id);
    const intruder = await sponsor('Intruder');
    expect((await pay(intruder, chosen.body.sponsorship.id)).status).toBe(404);
    expect((await request(app).get(`/api/sponsorships/${chosen.body.sponsorship.id}/payment`).set(auth(intruder.token))).status).toBe(404);
    const both = await request(app)
      .post('/api/payments')
      .set(auth(s.token))
      .field('sponsorshipId', String(chosen.body.sponsorship.id))
      .field('registrationId', '1')
      .field('method', 'jazzcash')
      .field('transactionRef', ref())
      .attach('receipt', PNG, { filename: 'slip.png', contentType: 'image/png' });
    expect(both.status).toBe(400);
  }, LONG);

  test('a rejection tells the sponsor why; they can pay again', async () => {
    const event = await publishedEvent();
    const s = await sponsor();
    const chosen = await choose(s, event.id, (await packageNamed('Silver')).id);
    const paid = await pay(s, chosen.body.sponsorship.id);
    const rejected = await request(app).patch(`/api/payments/${paid.body.payment.id}/reject`).set(auth(organizer.token)).send({ reason: 'Amount does not match.' });
    expect(rejected.body.outcome).toBe('rejected');
    const notes = await request(app).get('/api/notifications').set(auth(s.token));
    expect(notes.body.notifications[0].body).toContain('Amount does not match.');
    expect((await pay(s, chosen.body.sponsorship.id)).status).toBe(201);
  }, LONG);
});

describe('deliverables (FR-SPN-04, UC-16)', () => {
  test('the organizer marks one delivered -> the sponsor sees the progress and is notified', async () => {
    const { s, sponsorship } = await activeGold();
    const mine = await request(app).get('/api/sponsorships/mine').set(auth(s.token));
    const [first] = mine.body.sponsorships.find((x) => x.id === sponsorship.id).deliverables;

    const res = await request(app).patch(`/api/deliverables/${first.id}`).set(auth(organizer.token)).send({ status: 'delivered' });
    expect(res.status).toBe(200);
    const after = (await request(app).get('/api/sponsorships/mine').set(auth(s.token))).body.sponsorships.find((x) => x.id === sponsorship.id);
    expect(after.deliverables[0].status).toBe('delivered');
    expect(after.progress).toEqual({ delivered: 1, total: after.deliverables.length });
    const notes = await request(app).get('/api/notifications').set(auth(s.token));
    expect(notes.body.notifications[0]).toMatchObject({ kind: 'deliverable_delivered' });

    expect((await request(app).patch(`/api/deliverables/${first.id}`).set(auth(otherOrganizer.token)).send({ status: 'pending' })).status).toBe(404);
    expect((await request(app).patch(`/api/deliverables/${first.id}`).set(auth(s.token)).send({ status: 'pending' })).status).toBe(403);
    expect((await request(app).patch(`/api/deliverables/${first.id}`).set(auth(organizer.token)).send({ status: 'done' })).status).toBe(400);
  }, LONG);

  test("organizers list their own events' sponsors; the Admin sees all", async () => {
    const { event, sponsorship } = await activeGold();
    const own = await request(app).get(`/api/sponsorships?eventId=${event.id}`).set(auth(organizer.token));
    expect(own.body.sponsorships.map((x) => x.id)).toEqual([sponsorship.id]);
    const other = await request(app).get(`/api/sponsorships?eventId=${event.id}`).set(auth(otherOrganizer.token));
    expect(other.body.sponsorships).toEqual([]);
    const all = await request(app).get(`/api/sponsorships?eventId=${event.id}`).set(auth(admin.token));
    expect(all.body.sponsorships.map((x) => x.id)).toEqual([sponsorship.id]);
  }, LONG);

  test('cancelling the event cancels the sponsorship; its payment becomes refund due', async () => {
    const { event, s, payment } = await activeGold();
    expect((await request(app).patch(`/api/events/${event.id}/status`).set(auth(organizer.token)).send({ status: 'cancelled' })).status).toBe(200);
    const mine = (await request(app).get('/api/sponsorships/mine').set(auth(s.token))).body.sponsorships.find((x) => x.event.id === event.id);
    expect(mine.status).toBe('cancelled');
    const history = await request(app).get('/api/payments/mine').set(auth(s.token));
    expect(history.body.payments.find((p) => p.id === payment.id).status).toBe('refund_pending');
  }, LONG);
});
