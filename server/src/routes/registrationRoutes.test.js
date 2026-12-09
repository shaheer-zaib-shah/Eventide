const request = require('supertest');

const h = require('../../tests/helpers');

const { app, container } = h.buildTestApp();

const db = container.db;

const auth = (token) => ({ Authorization: `Bearer ${token}` });

const DAY = '2030-12-30'; // overlap test day, after every other test event

let admin;

let organizer;

let otherOrganizer;

let venue;

afterAll(() => db.end());

// A new participant account with a token. The token is issued directly:
// this file needs dozens of accounts, more than the login rate limit allows
// (login itself is tested in auth.test.js).
async function participant(fullName = 'Hamza Tariq') {
  const user = await h.signUp(app, h.participantData({ fullName }));
  const token = container.helpers.tokenService.issue({ getId: () => user.id, getRole: () => 'participant' });
  return { ...user, token };
}

let dayCount = 0;

// A published event on its own day, so events never clash with each other.
async function publishedEvent(overrides = {}, { publish = true, token = organizer.token } = {}) {
  dayCount += 1;
  const day = new Date(Date.UTC(2030, 3, 1) + dayCount * 86400000).toISOString().slice(0, 10);
  const body = {
    title: 'Registration Test Event',
    category: 'tech',
    type: 'individual',
    maxEntries: 5,
    fee: 500,
    paymentDetails: 'JazzCash 0300-1234567',
    prizePool: 0,
    venueId: venue.id,
    startsAt: `${day}T10:00:00+05:00`,
    endsAt: `${day}T12:00:00+05:00`,
    ...overrides,
  };
  const created = await request(app).post('/api/events').set(auth(token)).send(body);
  if (created.status !== 201) throw new Error(`event failed: ${created.status} ${JSON.stringify(created.body)}`);
  if (!publish) return created.body.event;
  const published = await request(app).patch(`/api/events/${created.body.event.id}/status`).set(auth(token)).send({ status: 'published' });
  return published.body.event;
}

const teamEvent = (overrides = {}) =>
  publishedEvent({ title: 'Team Event', type: 'team', minTeamSize: 3, maxTeamSize: 5, maxEntries: 3, ...overrides });

const register = (who, eventId, body = {}) => request(app).post(`/api/events/${eventId}/registrations`).set(auth(who.token)).send(body);

const seatsLeft = async (eventId) => (await request(app).get(`/api/events/${eventId}`)).body.event.entriesLeft;

beforeAll(async () => {
  admin = await h.adminToken(app);
  organizer = await h.staffAccount(app, admin, 'organizer', 'Sana Malik');
  otherOrganizer = await h.staffAccount(app, admin, 'organizer', 'Bilal Ahmed');
  venue = await h.newVenue(app, admin, { capacity: 500 });
});

describe('individual registration (FR-REG-01)', () => {
  test('201 PENDING_PAYMENT with a hold of the configured hours; seats left drops', async () => {
    const event = await publishedEvent();
    const p = await participant();
    const before = Date.now();
    const res = await register(p, event.id);
    expect(res.status).toBe(201);
    expect(res.body.registration).toMatchObject({ kind: 'individual', status: 'pending_payment', seatCount: 1, event: { id: event.id } });
    expect(res.body.registration.members).toEqual([expect.objectContaining({ id: p.id, isLeader: true })]);
    expect(res.body.warning).toBeNull();

    const { rows } = await db.query('SELECT seat_hold_hours FROM app_settings');
    const holdMs = new Date(res.body.registration.holdExpiresAt).getTime() - before;
    expect(Math.abs(holdMs - rows[0].seat_hold_hours * 3600 * 1000)).toBeLessThan(60 * 1000);
    expect(await seatsLeft(event.id)).toBe(4);
  });

  test('same user twice -> 409', async () => {
    const event = await publishedEvent();
    const p = await participant();
    await register(p, event.id);
    const res = await register(p, event.id);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('You are already registered for this event.');
  });

  test('a free event is confirmed at once, with no hold', async () => {
    const event = await publishedEvent({ fee: 0 });
    const res = await register(await participant(), event.id);
    expect(res.status).toBe(201);
    expect(res.body.registration).toMatchObject({ status: 'confirmed', holdExpiresAt: null });
  });

  test('full event -> 422 "Event is full."', async () => {
    const event = await publishedEvent({ maxEntries: 1 });
    expect((await register(await participant(), event.id)).status).toBe(201);
    const res = await register(await participant(), event.id);
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('Event is full.');
  });

  test('two people racing for the last seat: exactly one gets it', async () => {
    const event = await publishedEvent({ maxEntries: 1 });
    const [a, b] = await Promise.all([participant(), participant()]);
    const results = await Promise.all([register(a, event.id), register(b, event.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
    expect(await seatsLeft(event.id)).toBe(0);
  });

  test('draft -> 404; organizer -> 403; individual event with a team -> 422', async () => {
    const draft = await publishedEvent({}, { publish: false });
    const p = await participant();
    expect((await register(p, draft.id)).status).toBe(404);

    const event = await publishedEvent();
    expect((await register(organizer, event.id)).status).toBe(403);
    const res = await register(p, event.id, { teamName: 'Solo Squad' });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/individual event/);
  });
});

describe('team registration (FR-REG-02, FR-REG-04)', () => {
  test('leader + members within limits -> 201, seats = team size', async () => {
    const event = await teamEvent();
    const [leader, m1, m2] = [await participant('Ali Raza'), await participant('Sara Khan'), await participant('Omar Farooq')];
    const res = await register(leader, event.id, { teamName: 'Byte Me', memberEmails: [m1.email, m2.email.toUpperCase()] });
    expect(res.status).toBe(201);
    expect(res.body.registration).toMatchObject({ kind: 'team', seatCount: 3, team: { name: 'Byte Me', leaderId: leader.id } });
    expect(res.body.registration.members.map((m) => m.id).sort()).toEqual([leader.id, m1.id, m2.id].sort());
    expect(res.body.registration.members.find((m) => m.isLeader).id).toBe(leader.id);
  });

  test('team of 6 for an event of 3 to 5 -> 422 "Team size must be 3 to 5"', async () => {
    const event = await teamEvent();
    const people = await Promise.all([1, 2, 3, 4, 5, 6].map(() => participant()));
    const res = await register(people[0], event.id, { teamName: 'Too Many', memberEmails: people.slice(1).map((p) => p.email) });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/^Team size must be 3 to 5/);
    const small = await register(people[0], event.id, { teamName: 'Too Few', memberEmails: [people[1].email] });
    expect(small.status).toBe(422);
  });

  test('unknown e-mail -> 400 naming it; own e-mail or one listed twice -> 400', async () => {
    const event = await teamEvent();
    const [leader, m1] = [await participant(), await participant()];
    const unknown = h.uniqueEmail('nobody');
    const res = await register(leader, event.id, { teamName: 'Ghosts', memberEmails: [m1.email, unknown] });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain(unknown);
    expect(res.body.error.details.field).toBe('memberEmails');

    expect((await register(leader, event.id, { teamName: 'Selfie', memberEmails: [m1.email, leader.email] })).status).toBe(400);
    expect((await register(leader, event.id, { teamName: 'Echo', memberEmails: [m1.email, m1.email] })).status).toBe(400);
  });

  test('a staff e-mail is not a participant -> 400', async () => {
    const event = await teamEvent();
    const [leader, m1] = [await participant(), await participant()];
    const res = await register(leader, event.id, { teamName: 'Staffed', memberEmails: [m1.email, organizer.user.email] });
    expect(res.status).toBe(400);
  });

  test('team event without a team name -> 400', async () => {
    const event = await teamEvent();
    const res = await register(await participant(), event.id, {});
    expect(res.status).toBe(400);
    expect(res.body.error.details.field).toBe('teamName');
  });

  test('member already in another team -> 409 naming the member', async () => {
    const event = await teamEvent();
    const people = await Promise.all([1, 2, 3, 4, 5].map((i) => participant(`Person ${i}`)));
    expect((await register(people[0], event.id, { teamName: 'First', memberEmails: [people[1].email, people[2].email] })).status).toBe(201);
    const res = await register(people[3], event.id, { teamName: 'Second', memberEmails: [people[4].email, people[2].email] });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(`Person 3 (${people[2].email}) is already registered for this event.`);
  });

  test('duplicate team name (any case) -> 409', async () => {
    const event = await teamEvent();
    const people = await Promise.all([1, 2, 3, 4, 5, 6].map(() => participant()));
    await register(people[0], event.id, { teamName: 'Null Pointers', memberEmails: [people[1].email, people[2].email] });
    const res = await register(people[3], event.id, { teamName: 'null pointers', memberEmails: [people[4].email, people[5].email] });
    expect(res.status).toBe(409);
    expect(res.body.error.details.field).toBe('teamName');
  });

  test('a member sees the team registration in My registrations', async () => {
    const event = await teamEvent();
    const [leader, m1, m2] = [await participant(), await participant(), await participant()];
    await register(leader, event.id, { teamName: 'Visible', memberEmails: [m1.email, m2.email] });
    const res = await request(app).get('/api/registrations/mine').set(auth(m2.token));
    expect(res.status).toBe(200);
    expect(res.body.registrations).toEqual([expect.objectContaining({ kind: 'team', team: expect.objectContaining({ name: 'Visible' }) })]);
  });
});

describe('seat holds expire (FR-REG-06)', () => {
  test('a hold in the past -> EXPIRED by the job, seat freed, person may register again', async () => {
    const event = await publishedEvent({ maxEntries: 1 });
    const p = await participant();
    const { body } = await register(p, event.id);
    await db.query(`UPDATE registrations SET hold_expires_at = now() - interval '1 minute' WHERE registration_id = $1`, [body.registration.id]);

    const expired = await container.services.registrationService.expireHolds();
    expect(expired).toEqual(expect.arrayContaining([expect.objectContaining({ eventId: event.id, expired: 1 })]));
    const mine = await request(app).get('/api/registrations/mine').set(auth(p.token));
    expect(mine.body.registrations[0].status).toBe('expired');
    expect(await seatsLeft(event.id)).toBe(1);
    expect((await register(p, event.id)).status).toBe(201);
  });
});

describe('cancel (FR-REG-07)', () => {
  const cancel = (who, id) => request(app).delete(`/api/registrations/${id}`).set(auth(who.token));

  test('the leader cancels: seat and team name are free again', async () => {
    const event = await teamEvent({ maxEntries: 1 });
    const [leader, m1, m2] = [await participant(), await participant(), await participant()];
    const { body } = await register(leader, event.id, { teamName: 'Phoenix', memberEmails: [m1.email, m2.email] });

    expect((await cancel(m1, body.registration.id)).status).toBe(403); // a member, not the leader
    expect((await cancel(await participant(), body.registration.id)).status).toBe(404); // a stranger

    const res = await cancel(leader, body.registration.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ registration: { status: 'cancelled' }, refundDue: false });
    expect(await seatsLeft(event.id)).toBe(1);
    expect((await register(m1, event.id, { teamName: 'Phoenix', memberEmails: [leader.email, m2.email] })).status).toBe(201);
    expect((await cancel(leader, body.registration.id)).status).toBe(422); // already cancelled
  });

  test('cancelling a CONFIRMED paid registration says a refund is due', async () => {
    const event = await publishedEvent();
    const p = await participant();
    const { body } = await register(p, event.id);
    await db.query(`UPDATE registrations SET status = 'confirmed', hold_expires_at = NULL WHERE registration_id = $1`, [body.registration.id]);
    const res = await cancel(p, body.registration.id);
    expect(res.body).toMatchObject({ registration: { status: 'cancelled' }, refundDue: true });
  });

  test('after the event has started -> 422', async () => {
    const event = await publishedEvent();
    const p = await participant();
    const { body } = await register(p, event.id);
    await db.query(`UPDATE events SET starts_at = now() - interval '1 hour' WHERE event_id = $1`, [event.id]);
    const res = await cancel(p, body.registration.id);
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/already started/);
  });
});

describe('overlapping events (FR-REG-09)', () => {
  test('rounds overlapping a confirmed event -> 201 with a warning', async () => {
    const venue2 = await h.newVenue(app, admin, { capacity: 500 });
    const first = await publishedEvent({ title: 'Morning Hackathon', venueId: venue2.id, startsAt: `${DAY}T23:00:00+05:00`, endsAt: `${DAY}T23:50:00+05:00` });
    const second = await publishedEvent({ title: 'Late Quiz', startsAt: `${DAY}T23:30:00+05:00`, endsAt: `${DAY}T23:55:00+05:00` });
    const p = await participant();
    const { body } = await register(p, first.id);
    await db.query(`UPDATE registrations SET status = 'confirmed', hold_expires_at = NULL WHERE registration_id = $1`, [body.registration.id]);

    const res = await register(p, second.id);
    expect(res.status).toBe(201);
    expect(res.body.warning).toMatch(/overlap.*You have Morning Hackathon at 23:00–23:50 on 30 Dec 2030/);
  });
});

describe('organizer view (FR-REG-08)', () => {
  test('lists own event registrations, filters by status, exports CSV; others are refused', async () => {
    const event = await teamEvent({ title: 'Export Me' });
    const people = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => participant(`Member ${i}`)));
    await register(people[0], event.id, { teamName: 'Alpha', memberEmails: [people[1].email, people[2].email] });
    const second = await register(people[3], event.id, { teamName: '=HYPERLINK("x")', memberEmails: [people[4].email, people[5].email] });
    await request(app).delete(`/api/registrations/${second.body.registration.id}`).set(auth(people[3].token));

    const list = await request(app).get(`/api/events/${event.id}/registrations`).set(auth(organizer.token));
    expect(list.status).toBe(200);
    expect(list.body.registrations).toHaveLength(2);
    const pending = await request(app).get(`/api/events/${event.id}/registrations?status=pending_payment`).set(auth(organizer.token));
    expect(pending.body.registrations.map((r) => r.team.name)).toEqual(['Alpha']);

    expect((await request(app).get(`/api/events/${event.id}/registrations`).set(auth(otherOrganizer.token))).status).toBe(403);
    expect((await request(app).get(`/api/events/${event.id}/registrations`).set(auth(people[0].token))).status).toBe(403);
    expect((await request(app).get(`/api/events/${event.id}/registrations`).set(auth(admin))).status).toBe(200);

    const csv = await request(app).get(`/api/events/${event.id}/registrations/export`).set(auth(organizer.token));
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.headers['content-disposition']).toBe('attachment; filename="export-me-registrations.csv"');
    const lines = csv.text.trim().split('\r\n');
    expect(lines).toHaveLength(3); // header + one row per registration
    expect(lines[0]).toMatch(/^"Registration","Status","Team"/);
    expect(lines[1]).toContain('"Alpha"');
    expect(lines[2]).toContain(`"'=HYPERLINK(""x"")"`); // formula neutralised
  });
});

describe('event changes and registrations', () => {
  test('maximum entries cannot go below those registered', async () => {
    const event = await publishedEvent({ maxEntries: 3 });
    await register(await participant(), event.id);
    await register(await participant(), event.id);
    const res = await request(app).patch(`/api/events/${event.id}`).set(auth(organizer.token)).send({ maxEntries: 1 });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/^2 entries are already registered/);
    expect((await request(app).patch(`/api/events/${event.id}`).set(auth(organizer.token)).send({ maxEntries: 2 })).status).toBe(200);
  });

  test('cancelling the event cancels its registrations', async () => {
    const event = await publishedEvent();
    const p = await participant();
    await register(p, event.id);
    await request(app).patch(`/api/events/${event.id}/status`).set(auth(organizer.token)).send({ status: 'cancelled' });
    const mine = await request(app).get('/api/registrations/mine').set(auth(p.token));
    expect(mine.body.registrations[0].status).toBe('cancelled');
  });
});

