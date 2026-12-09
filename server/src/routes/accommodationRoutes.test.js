// Module 9 API on the Neon test branch: stay requests, payment, allocation,
// check-in / check-out, rooms and the hostel settings.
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
const ref = () => `ACC-${Date.now().toString(36)}-${(refCount += 1)}`;

afterAll(() => db.end());

beforeAll(async () => {
  admin = { token: await h.adminToken(app) };
  organizer = await h.staffAccount(app, admin.token, 'organizer', 'Sana Malik');
  otherOrganizer = await h.staffAccount(app, admin.token, 'organizer', 'Bilal Ahmed');
  venue = await h.newVenue(app, admin.token);
}, LONG);

// Each event gets its own day, a week apart, so stays never share nights across tests.
let weekCount = 0;
// A different stretch of weeks on every run: stays left in the shared test database never overlap.
const RUN_OFFSET = Math.floor(Date.now() / 1000) % 1500;
const dayAfter = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

async function freeEvent(token = organizer.token) {
  weekCount += 1;
  const day = new Date(Date.UTC(2033, 0, 4) + (weekCount + RUN_OFFSET) * 7 * 86400000).toISOString().slice(0, 10);
  const created = await request(app)
    .post('/api/events')
    .set(auth(token))
    .send({ title: 'Stay Test Event', category: 'tech', type: 'individual', maxEntries: 40, fee: 0, paymentDetails: '', prizePool: 0, venueId: venue.id, startsAt: `${day}T10:00:00+05:00`, endsAt: `${day}T12:00:00+05:00` });
  if (created.status !== 201) throw new Error(`event failed: ${created.status} ${JSON.stringify(created.body)}`);
  const pub = await request(app).patch(`/api/events/${created.body.event.id}/status`).set(auth(token)).send({ status: 'published' });
  if (pub.status !== 200) throw new Error(`publish failed: ${pub.status} ${JSON.stringify(pub.body)}`);
  return { ...created.body.event, day };
}

async function participant(gender = 'female') {
  const data = h.participantData({ gender, fullName: gender === 'female' ? 'Ayesha Raza' : 'Hamza Tariq' });
  const user = await h.signUp(app, data);
  return { ...user, token: await h.login(app, data.email, data.password) };
}

// A participant confirmed in the (free) event.
async function confirmedGuest(event, gender = 'female') {
  const p = await participant(gender);
  const res = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(p.token)).send({});
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return p;
}

const ask = (who, roomType, checkIn, checkOut) => request(app).post('/api/accommodation/requests').set(auth(who.token)).send({ roomType, checkIn, checkOut });

function pay(who, requestId) {
  return request(app)
    .post('/api/payments')
    .set(auth(who.token))
    .field('accommodationRequestId', String(requestId))
    .field('method', 'jazzcash')
    .field('transactionRef', ref())
    .attach('receipt', PNG, { filename: 'slip.png', contentType: 'image/png' });
}

// Requests, pays and has the Admin verify: returns the verify response.
async function paidStay(who, roomType, checkIn, checkOut) {
  const asked = await ask(who, roomType, checkIn, checkOut);
  if (asked.status !== 201) throw new Error(`request failed: ${asked.status} ${JSON.stringify(asked.body)}`);
  const paid = await pay(who, asked.body.request.id);
  if (paid.status !== 201) throw new Error(`pay failed: ${paid.status} ${JSON.stringify(paid.body)}`);
  const verified = await request(app).patch(`/api/payments/${paid.body.payment.id}/verify`).set(auth(admin.token));
  return { request: asked.body.request, payment: paid.body.payment, verified };
}

const stayOf = async (who) => (await request(app).get('/api/accommodation').set(auth(who.token))).body.request;

describe('requesting a stay (FR-ACC-01, FR-ACC-02)', () => {
  test('without a confirmed registration: 422', async () => {
    const p = await participant();
    const res = await ask(p, 'double', '2033-01-01', '2033-01-02');
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/confirmed registration/);
  }, LONG);

  test('the page shows the allowed dates; outside them is refused; inside, the charge is nights × price', async () => {
    const event = await freeEvent();
    const p = await confirmedGuest(event);
    const page = await request(app).get('/api/accommodation').set(auth(p.token));
    expect(page.status).toBe(200);
    expect(page.body.window).toMatchObject({ earliestCheckIn: dayAfter(event.day, -1), latestCheckOut: dayAfter(event.day, 1) });
    expect(page.body.prices).toEqual({ single: 2000, double: 1200, dormitory: 600 });

    const early = await ask(p, 'double', dayAfter(event.day, -2), dayAfter(event.day, 1));
    expect(early.status).toBe(422);
    expect(early.body.error.details.field).toBe('checkIn');
    const late = await ask(p, 'double', dayAfter(event.day, -1), dayAfter(event.day, 2));
    expect(late.body.error.details.field).toBe('checkOut');

    const res = await ask(p, 'double', dayAfter(event.day, -1), dayAfter(event.day, 1));
    expect(res.status).toBe(201);
    expect(res.body.request).toMatchObject({ status: 'pending_payment', nights: 2, pricePerNight: 1200, amount: 2400 });

    const second = await ask(p, 'single', dayAfter(event.day, -1), event.day);
    expect(second.status).toBe(409);

    const quote = await request(app).get(`/api/accommodation/requests/${res.body.request.id}/payment`).set(auth(p.token));
    expect(quote.body).toMatchObject({ amount: 2400, payTo: { organizerName: 'Eventide hostel (Admin)' } });
  }, LONG);

  test('a participant may withdraw an unpaid request and ask again', async () => {
    const event = await freeEvent();
    const p = await confirmedGuest(event);
    const first = await ask(p, 'double', event.day, dayAfter(event.day, 1));
    const cancelled = await request(app).post(`/api/accommodation/requests/${first.body.request.id}/cancel`).set(auth(p.token));
    expect(cancelled.body.request.status).toBe('cancelled');
    expect((await ask(p, 'single', event.day, dayAfter(event.day, 1))).status).toBe(201);
  }, LONG);

  test('bad input: 400; other roles: 403', async () => {
    const p = await participant();
    expect((await ask(p, 'suite', '2033-01-01', '2033-01-02')).body.error.details.field).toBe('roomType');
    expect((await ask(p, 'single', '01/01/2033', '2033-01-02')).body.error.details.field).toBe('checkIn');
    expect((await ask(organizer, 'single', '2033-01-01', '2033-01-02')).status).toBe(403);
  }, LONG);
});

describe('payment and allocation (FR-ACC-03, FR-ACC-04)', () => {
  test('only the Admin verifies a stay payment; verifying gives a room of the type and gender', async () => {
    const event = await freeEvent();
    const p = await confirmedGuest(event);
    const asked = await ask(p, 'double', dayAfter(event.day, -1), dayAfter(event.day, 1));
    const paid = await pay(p, asked.body.request.id);
    expect(paid.status).toBe(201);
    expect(paid.body.payment).toMatchObject({ type: 'accommodation', amount: 2400 });

    expect((await request(app).patch(`/api/payments/${paid.body.payment.id}/verify`).set(auth(organizer.token))).status).toBe(404);
    const verified = await request(app).patch(`/api/payments/${paid.body.payment.id}/verify`).set(auth(admin.token));
    expect(verified.status).toBe(200);
    expect(verified.body.outcome).toBe('allocated');

    const stay = await stayOf(p);
    expect(stay.status).toBe('allocated');
    expect(stay.allocation.automatic).toBe(true);
    const rooms = (await request(app).get('/api/rooms').set(auth(admin.token))).body.rooms;
    const room = rooms.find((r) => r.id === stay.allocation.room.id);
    expect(room).toMatchObject({ type: 'double', gender: 'female' });
  }, LONG);

  test('when only rooms for the other gender are free, the request is WAITLISTED', async () => {
    const event = await freeEvent();
    const rooms = (await request(app).get('/api/rooms').set(auth(admin.token))).body.rooms;
    const femaleSingles = rooms.filter((r) => r.type === 'single' && r.gender === 'female' && r.isActive).length;
    const [from, to] = [event.day, dayAfter(event.day, 1)];
    for (let i = 0; i < femaleSingles; i += 1) {
      const filled = await paidStay(await confirmedGuest(event), 'single', from, to);
      expect(filled.verified.body.outcome).toBe('allocated');
    }
    const late = await confirmedGuest(event);
    const { verified, request: stay } = await paidStay(late, 'single', from, to);
    expect(verified.body.outcome).toBe('waitlisted');
    expect((await stayOf(late)).status).toBe('waitlisted');

    // The Admin sees it waiting; a male single room is refused by the gender check.
    const waiting = await request(app).get('/api/accommodation/requests?status=waitlisted').set(auth(admin.token));
    expect(waiting.body.requests.some((r) => r.id === stay.id)).toBe(true);
    const maleSingle = rooms.find((r) => r.type === 'single' && r.gender === 'male' && r.isActive);
    const wrong = await request(app).post(`/api/accommodation/requests/${stay.id}/allocate`).set(auth(admin.token)).send({ roomId: maleSingle.id });
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.message).toMatch(/other gender/);
  }, 10 * LONG);

  test('manual allocation keeps the capacity rule: a third guest in a Double is 422', async () => {
    const event = await freeEvent();
    const [from, to] = [event.day, dayAfter(event.day, 1)];
    const room = (await request(app).post('/api/rooms').set(auth(admin.token)).send({ name: `T-${Date.now().toString(36).slice(-6)}`, type: 'double', gender: 'female' })).body.room;
    expect(room.capacity).toBe(2);

    const guests = [];
    for (let i = 0; i < 3; i += 1) guests.push(await paidStay(await confirmedGuest(event), 'double', from, to));
    expect((await request(app).post(`/api/accommodation/requests/${guests[0].request.id}/allocate`).set(auth(admin.token)).send({ roomId: room.id })).status).toBe(200);
    expect((await request(app).post(`/api/accommodation/requests/${guests[1].request.id}/allocate`).set(auth(admin.token)).send({ roomId: room.id })).status).toBe(200);
    const third = await request(app).post(`/api/accommodation/requests/${guests[2].request.id}/allocate`).set(auth(admin.token)).send({ roomId: room.id });
    expect(third.status).toBe(422);
    expect(third.body.error.message).toMatch(/full/);
    expect((await request(app).post(`/api/accommodation/requests/${guests[2].request.id}/allocate`).set(auth(organizer.token)).send({ roomId: room.id })).status).toBe(403);
  }, 5 * LONG);
});

describe('check-in and check-out (FR-ACC-05)', () => {
  test('the event\'s organizer checks the guest in and out; check-out frees a place', async () => {
    const event = await freeEvent();
    const p = await confirmedGuest(event, 'male');
    const { request: stay } = await paidStay(p, 'dormitory', event.day, dayAfter(event.day, 1));
    const roomId = (await stayOf(p)).allocation.room.id;

    expect((await request(app).post(`/api/accommodation/requests/${stay.id}/check-out`).set(auth(organizer.token))).status).toBe(422);
    expect((await request(app).post(`/api/accommodation/requests/${stay.id}/check-in`).set(auth(otherOrganizer.token))).status).toBe(404);
    expect((await request(app).post(`/api/accommodation/requests/${stay.id}/check-in`).set(auth(organizer.token))).body.request.status).toBe('checked_in');

    const guests = await request(app).get('/api/accommodation/requests').set(auth(organizer.token));
    expect(guests.body.requests.find((r) => r.id === stay.id).events).toContain('Stay Test Event');
    const others = await request(app).get('/api/accommodation/requests').set(auth(otherOrganizer.token));
    expect(others.body.requests.some((r) => r.id === stay.id)).toBe(false);

    const guestsOn = async () => (await db.query('SELECT fn_room_guests_on($1, $2::date) AS n', [roomId, event.day])).rows[0].n;
    const before = await guestsOn();
    const out = await request(app).post(`/api/accommodation/requests/${stay.id}/check-out`).set(auth(organizer.token));
    expect(out.body.request.status).toBe('checked_out');
    expect(await guestsOn()).toBe(before - 1);
  }, 2 * LONG);
});

describe('rooms and hostel settings (Admin)', () => {
  test('add, resize and close a room; organizers cannot', async () => {
    const name = `D-${Date.now().toString(36).slice(-6)}`;
    const added = await request(app).post('/api/rooms').set(auth(admin.token)).send({ name, type: 'dormitory', gender: 'male', capacity: 6 });
    expect(added.status).toBe(201);
    expect((await request(app).post('/api/rooms').set(auth(admin.token)).send({ name, type: 'single', gender: 'male' })).status).toBe(409);
    expect((await request(app).patch(`/api/rooms/${added.body.room.id}`).set(auth(admin.token)).send({ capacity: 20 })).body.error.details.field).toBe('capacity');
    const closed = await request(app).patch(`/api/rooms/${added.body.room.id}`).set(auth(admin.token)).send({ capacity: 4, isActive: false });
    expect(closed.body.room).toMatchObject({ capacity: 4, isActive: false });
    expect((await request(app).get('/api/rooms').set(auth(organizer.token))).status).toBe(403);
  }, LONG);

  test('new nightly prices apply to new requests only', async () => {
    const event = await freeEvent();
    const p = await confirmedGuest(event);
    const before = await ask(p, 'single', event.day, dayAfter(event.day, 1));
    try {
      const changed = await request(app).put('/api/hostel').set(auth(admin.token)).send({ prices: { single: 2500 }, paymentDetails: 'Meezan Bank 0101-99 (Eventide Hostel)' });
      expect(changed.body.hostel).toMatchObject({ prices: { single: 2500 }, paymentDetails: 'Meezan Bank 0101-99 (Eventide Hostel)', checkoutTime: '12:00' });
      expect((await stayOf(p)).pricePerNight).toBe(before.body.request.pricePerNight);
      const quote = await request(app).get(`/api/accommodation/requests/${before.body.request.id}/payment`).set(auth(p.token));
      expect(quote.body.payTo.paymentDetails).toBe('Meezan Bank 0101-99 (Eventide Hostel)');
    } finally {
      await request(app).put('/api/hostel').set(auth(admin.token)).send({ prices: { single: 2000 } });
    }
    expect((await request(app).put('/api/hostel').set(auth(organizer.token)).send({ prices: { single: 1 } })).status).toBe(403);
  }, LONG);
});
