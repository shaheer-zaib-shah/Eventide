const request = require('supertest');

const h = require('../../tests/helpers');

const { app, container } = h.buildTestApp();

const db = container.db;

const auth = (token) => ({ Authorization: `Bearer ${token}` });

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);

const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(100, 32)]);

const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 0)]);

let admin;

let organizer;

let otherOrganizer;

let venue;

let refCount = 0;

const ref = () => `TXN-${Date.now().toString(36)}-${(refCount += 1)}`;

afterAll(() => db.end());

async function participant(fullName = 'Ayesha Noor') {
  const user = await h.signUp(app, h.participantData({ fullName }));
  const token = container.helpers.tokenService.issue({ getId: () => user.id, getRole: () => 'participant' });
  return { ...user, token };
}

let dayCount = 0;

async function publishedEvent(overrides = {}, token = organizer.token) {
  dayCount += 1;
  const day = new Date(Date.UTC(2030, 7, 1) + dayCount * 86400000).toISOString().slice(0, 10);
  const created = await request(app)
    .post('/api/events')
    .set(auth(token))
    .send({
      title: 'Payment Test Event',
      category: 'tech',
      type: 'individual',
      maxEntries: 5,
      fee: 1500,
      paymentDetails: 'JazzCash 0300-1234567 (Sana Malik)',
      prizePool: 0,
      venueId: venue.id,
      startsAt: `${day}T10:00:00+05:00`,
      endsAt: `${day}T12:00:00+05:00`,
      ...overrides,
    });
  if (created.status !== 201) throw new Error(`event failed: ${created.status} ${JSON.stringify(created.body)}`);
  await request(app).patch(`/api/events/${created.body.event.id}/status`).set(auth(token)).send({ status: 'published' });
  return created.body.event;
}

// A participant with a pending registration for a new event.
async function pendingRegistration(eventOverrides = {}, eventToken) {
  const event = await publishedEvent(eventOverrides, eventToken);
  const payer = await participant();
  const res = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(payer.token)).send({});
  return { event, payer, registration: res.body.registration };
}

// Multipart, as the browser sends it. A screenshot is attached unless file is null.
const SCREENSHOT = { data: PNG, name: 'screenshot.png', type: 'image/png' };
function pay(who, fields, file = SCREENSHOT) {
  const req = request(app).post('/api/payments').set(auth(who.token));
  for (const [k, v] of Object.entries(fields)) req.field(k, String(v));
  if (file) req.attach('receipt', file.data, { filename: file.name, contentType: file.type });
  return req;
}

const verify = (who, id) => request(app).patch(`/api/payments/${id}/verify`).set(auth(who.token));

const reject = (who, id, reason) => request(app).patch(`/api/payments/${id}/reject`).set(auth(who.token)).send({ reason });

const regStatus = async (id) => (await db.query('SELECT status FROM registrations WHERE registration_id = $1', [id])).rows[0].status;

beforeAll(async () => {
  admin = { token: await h.adminToken(app) };
  organizer = await h.staffAccount(app, admin.token, 'organizer', 'Sana Malik');
  otherOrganizer = await h.staffAccount(app, admin.token, 'organizer', 'Bilal Ahmed');
  venue = await h.newVenue(app, admin.token, { capacity: 500 });
});

describe('submit a payment (FR-PAY-01, FR-PAY-02, UC-06)', () => {
  test('quote: the amount is the event fee, worked out on the server', async () => {
    const { payer, registration } = await pendingRegistration();
    const res = await request(app).get(`/api/registrations/${registration.id}/payment`).set(auth(payer.token));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      amount: 1500,
      payments: [],
      registration: { id: registration.id, status: 'pending_payment' },
      payTo: { organizerName: 'Sana Malik', paymentDetails: 'JazzCash 0300-1234567 (Sana Malik)' },
    });
  });

  test('201 PENDING with the server amount; an amount in the request is refused, never used', async () => {
    const { payer, registration } = await pendingRegistration();
    const withAmount = await pay(payer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref(), amount: 1 });
    expect(withAmount.status).toBe(400);
    expect(withAmount.body.error.message).toBe('amount: is worked out by the server; do not send it');

    const res = await pay(payer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() });
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({
      type: 'registration',
      amount: 1500,
      method: 'jazzcash',
      status: 'pending',
      receipt: { fileName: 'screenshot.png', mimeType: 'image/png', size: PNG.length },
      payer: { id: payer.id },
      registration: { id: registration.id, status: 'pending_payment', kind: 'individual' },
    });
  });

  test('a team pays the event fee once, per team, and only the leader pays', async () => {
    const event = await publishedEvent({ type: 'team', minTeamSize: 2, maxTeamSize: 3, fee: 3000 });
    const [leader, member] = [await participant('Leader One'), await participant('Member Two')];
    const reg = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(leader.token)).send({ teamName: 'Paying Team', memberEmails: [member.email] });
    expect(reg.status).toBe(201);
    expect((await pay(member, { registrationId: reg.body.registration.id, method: 'easypaisa', transactionRef: ref() })).status).toBe(403);
    const res = await pay(leader, { registrationId: reg.body.registration.id, method: 'easypaisa', transactionRef: ref() }, { data: PNG, name: 'slip.png', type: 'image/png' });
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({ amount: 3000, registration: { kind: 'team', teamName: 'Paying Team' }, receipt: { mimeType: 'image/png', size: PNG.length } });
  });

  test('screenshot: required; PNG and PDF kept; type comes from the bytes; .exe and over 2 MB -> 400', async () => {
    const { payer, registration } = await pendingRegistration();
    const base = { registrationId: registration.id, method: 'bank_transfer' };

    const none = await pay(payer, { ...base, transactionRef: ref() }, null);
    expect(none.status).toBe(400);
    expect(none.body.error).toMatchObject({ message: 'receipt: attach a screenshot of the transaction', details: { field: 'receipt' } });

    const exe = await pay(payer, { ...base, transactionRef: ref() }, { data: EXE, name: 'receipt.png', type: 'image/png' });
    expect(exe.status).toBe(400);
    expect(exe.body.error).toMatchObject({ message: 'receipt: must be a JPG, PNG or PDF file', details: { field: 'receipt' } });

    const big = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]);
    const tooBig = await pay(payer, { ...base, transactionRef: ref() }, { data: big, name: 'r.pdf', type: 'application/pdf' });
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.error.message).toBe('receipt: must be at most 2 MB');

    const ok = await pay(payer, { ...base, transactionRef: ref() }, { data: PDF, name: '../../bank slip.exe', type: 'image/png' });
    expect(ok.status).toBe(201);
    expect(ok.body.payment.receipt).toEqual({ fileName: 'bank-slip.pdf', mimeType: 'application/pdf', size: PDF.length });

    const file = await request(app).get(`/api/payments/${ok.body.payment.id}/receipt`).set(auth(payer.token)).buffer(true).parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['content-disposition']).toBe('attachment; filename="bank-slip.pdf"');
    expect(Buffer.compare(file.body, PDF)).toBe(0);
  });

  test('FR-PAY-05: a reused reference -> 409 on the transactionRef field, in any case', async () => {
    const a = await pendingRegistration();
    const b = await pendingRegistration();
    const used = ref();
    expect((await pay(a.payer, { registrationId: a.registration.id, method: 'jazzcash', transactionRef: used })).status).toBe(201);
    const res = await pay(b.payer, { registrationId: b.registration.id, method: 'jazzcash', transactionRef: `  ${used.toLowerCase()} ` });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ message: 'This transaction reference has already been used.', details: { field: 'transactionRef' } });
  });

  test('one payment waits at a time; a hold that ran out -> 422 "Registration expired, register again."', async () => {
    const { payer, registration } = await pendingRegistration();
    expect((await pay(payer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() })).status).toBe(201);
    const second = await pay(payer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() });
    expect(second.status).toBe(409);

    const late = await pendingRegistration();
    await db.query("UPDATE registrations SET hold_expires_at = now() - interval '1 minute' WHERE registration_id = $1", [late.registration.id]);
    const res = await pay(late.payer, { registrationId: late.registration.id, method: 'jazzcash', transactionRef: ref() });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('Registration expired, register again.');
    expect(await regStatus(late.registration.id)).toBe('expired');
  });

  test("someone else's registration -> 404; organizers cannot submit -> 403; bad method -> 400", async () => {
    const { registration } = await pendingRegistration();
    const stranger = await participant();
    expect((await pay(stranger, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() })).status).toBe(404);
    expect((await pay(organizer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() })).status).toBe(403);
    const bad = await pay(stranger, { registrationId: registration.id, method: 'cash', transactionRef: ref() });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.field).toBe('method');
  });
});

describe('verify and reject (FR-PAY-03, FR-PAY-04, FR-PAY-07, BR-10, UC-07)', () => {
  test('organizer verifies: payment VERIFIED, registration CONFIRMED, hold cleared', async () => {
    const { payer, registration } = await pendingRegistration();
    const paid = await pay(payer, { registrationId: registration.id, method: 'bank_transfer', transactionRef: ref() });
    const res = await verify(organizer, paid.body.payment.id);
    expect(res.status).toBe(200);
    expect(res.body.outcome).toBe('confirmed');
    expect(res.body.payment).toMatchObject({ status: 'verified', registration: { status: 'confirmed' } });
    expect(res.body.payment.reviewedAt).toBeTruthy();
    const mine = await request(app).get('/api/registrations/mine').set(auth(payer.token));
    expect(mine.body.registrations[0]).toMatchObject({ status: 'confirmed', holdExpiresAt: null });

    expect((await verify(organizer, paid.body.payment.id)).status).toBe(409); // already verified
    const again = await pay(payer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() });
    expect(again.status).toBe(409); // FR-PAY-07
    expect(again.body.error.message).toBe('This registration is already paid and confirmed.');
  });

  test('organizer of another event -> 403; the payer cannot verify -> 403; the Admin can', async () => {
    const { payer, registration } = await pendingRegistration();
    const paid = await pay(payer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() });
    expect((await verify(otherOrganizer, paid.body.payment.id)).status).toBe(404); // not even visible
    expect((await verify(payer, paid.body.payment.id)).status).toBe(403);
    expect((await verify(admin, paid.body.payment.id)).status).toBe(200);
  });

  test('reject needs a reason the payer sees; the hold runs on and they can pay again', async () => {
    const { payer, registration } = await pendingRegistration();
    const paid = await pay(payer, { registrationId: registration.id, method: 'easypaisa', transactionRef: ref() });
    expect((await reject(organizer, paid.body.payment.id, '')).status).toBe(400);
    const res = await reject(organizer, paid.body.payment.id, 'No such transfer on our statement.');
    expect(res.status).toBe(200);
    expect(res.body.payment).toMatchObject({ status: 'rejected', rejectionReason: 'No such transfer on our statement.' });
    expect(await regStatus(registration.id)).toBe('pending_payment');

    const history = await request(app).get('/api/payments/mine').set(auth(payer.token));
    expect(history.body.payments[0]).toMatchObject({ status: 'rejected', rejectionReason: 'No such transfer on our statement.' });
    expect((await pay(payer, { registrationId: registration.id, method: 'easypaisa', transactionRef: ref() })).status).toBe(201);
  });

  test('a payment under review keeps the place past the hold; after a rejection the hold expires', async () => {
    const { payer, registration } = await pendingRegistration();
    const paid = await pay(payer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() });
    await db.query("UPDATE registrations SET hold_expires_at = now() - interval '1 minute' WHERE registration_id = $1", [registration.id]);
    await container.services.registrationService.expireHolds();
    expect(await regStatus(registration.id)).toBe('pending_payment');

    await reject(organizer, paid.body.payment.id, 'Reference does not match.');
    await container.services.registrationService.expireHolds();
    expect(await regStatus(registration.id)).toBe('expired');
  });

  test('cancelling a paid registration marks its payment REFUND_PENDING (FR-REG-07)', async () => {
    const { payer, registration } = await pendingRegistration();
    const paid = await pay(payer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() });
    await verify(organizer, paid.body.payment.id);
    const cancel = await request(app).delete(`/api/registrations/${registration.id}`).set(auth(payer.token));
    expect(cancel.body).toMatchObject({ refundDue: true, registration: { status: 'cancelled' } });
    const after = await request(app).get(`/api/payments/${paid.body.payment.id}`).set(auth(payer.token));
    expect(after.body.payment.status).toBe('refund_pending');
  });

  test('verifying a payment whose registration was cancelled meanwhile: refund due, nothing confirmed', async () => {
    const { payer, registration } = await pendingRegistration();
    const paid = await pay(payer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() });
    await request(app).delete(`/api/registrations/${registration.id}`).set(auth(payer.token));
    const res = await verify(organizer, paid.body.payment.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ outcome: 'refund_due', payment: { status: 'refund_pending' } });
    expect(await regStatus(registration.id)).toBe('cancelled');
  });
});

describe('payment lists (FR-PAY-06)', () => {
  test('organizer sees only own events; the Admin filters by status; the payer sees own history', async () => {
    const mine = await pendingRegistration();
    const theirs = await pendingRegistration({}, otherOrganizer.token);
    const p1 = await pay(mine.payer, { registrationId: mine.registration.id, method: 'jazzcash', transactionRef: ref() });
    const p2 = await pay(theirs.payer, { registrationId: theirs.registration.id, method: 'jazzcash', transactionRef: ref() });
    await verify(otherOrganizer, p2.body.payment.id);

    const own = await request(app).get('/api/payments?status=pending').set(auth(organizer.token));
    expect(own.status).toBe(200);
    const ids = own.body.payments.map((p) => p.id);
    expect(ids).toContain(p1.body.payment.id);
    expect(ids).not.toContain(p2.body.payment.id);
    expect(own.body.payments.every((p) => p.status === 'pending')).toBe(true);

    const all = await request(app).get(`/api/payments?status=verified&type=registration&eventId=${theirs.event.id}`).set(auth(admin.token));
    expect(all.body.payments.map((p) => p.id)).toEqual([p2.body.payment.id]);
    expect(all.body.total).toBe(1);

    const today = new Date().toISOString().slice(0, 10);
    const dated = await request(app).get(`/api/payments?from=2000-01-01&to=2000-01-02`).set(auth(admin.token));
    expect(dated.body.payments).toEqual([]);
    expect((await request(app).get(`/api/payments?from=${today}&to=${today}`).set(auth(admin.token))).body.total).toBeGreaterThan(0);

    const history = await request(app).get('/api/payments/mine').set(auth(mine.payer.token));
    expect(history.body.payments.map((p) => p.id)).toEqual([p1.body.payment.id]);

    expect((await request(app).get('/api/payments').set(auth(mine.payer.token))).status).toBe(403);
    expect((await request(app).get(`/api/payments/${p1.body.payment.id}`).set(auth(theirs.payer.token))).status).toBe(404);
    expect((await request(app).get('/api/payments?status=paid').set(auth(admin.token))).status).toBe(400);
  });

  test('after paying, the ticket and the dashboard show the payment as under review, not as still to pay', async () => {
    const { payer, registration } = await pendingRegistration();
    const mine = async () => (await request(app).get('/api/registrations/mine').set(auth(payer.token))).body.registrations.find((r) => r.id === registration.id);
    expect(await mine()).toMatchObject({ status: 'pending_payment', paymentUnderReview: false });

    const sent = await pay(payer, { registrationId: registration.id, method: 'jazzcash', transactionRef: ref() });
    expect(sent.status).toBe(201);
    expect(await mine()).toMatchObject({ status: 'pending_payment', paymentUnderReview: true });
    const dash = (await request(app).get('/api/dashboard').set(auth(payer.token))).body.dashboard.widgets.participantSummary;
    expect(dash).toMatchObject({ pendingPayment: 0, paymentsUnderReview: 1, nextHoldEndsAt: null });

    expect((await verify(organizer, sent.body.payment.id)).status).toBe(200);
    expect(await mine()).toMatchObject({ status: 'confirmed', paymentUnderReview: false });
  });
});
