// Venues, events and rounds through the API (FR-EV-01..05, FR-EV-08, BR-01, BR-02).
const request = require('supertest');
const h = require('../helpers');

const { app, container } = h.buildTestApp();
const db = container.db;
const auth = (token) => ({ Authorization: `Bearer ${token}` });

const DAY = '2030-03-12';
let admin;
let organizer;
let otherOrganizer;
let participant;

afterAll(() => db.end());

beforeAll(async () => {
  admin = await h.adminToken(app);
  organizer = await h.staffAccount(app, admin, 'organizer', 'Sana Malik');
  otherOrganizer = await h.staffAccount(app, admin, 'organizer', 'Bilal Ahmed');
  const data = h.participantData();
  await h.signUp(app, data);
  participant = { token: await h.login(app, data.email, data.password) };
});

const eventData = (venueId, overrides = {}) => ({
  title: 'Speed Programming',
  category: 'tech',
  description: 'Solve as many problems as you can in three hours.',
  rules: 'Teams of 2 to 3. No internet.',
  type: 'team',
  minTeamSize: 2,
  maxTeamSize: 3,
  maxEntries: 20,
  fee: 1500,
  prizePool: 50000,
  venueId,
  startsAt: h.at(DAY, '09:00'),
  endsAt: h.at(DAY, '12:00'),
  ...overrides,
});

const createEvent = (token, body) => request(app).post('/api/events').set(auth(token)).send(body);

describe('venues (FR-EV-08)', () => {
  test('Admin adds a venue; organizers can list venues', async () => {
    const venue = await h.newVenue(app, admin, { capacity: 45, facilities: ['Projector'] });
    expect(venue).toMatchObject({ type: 'lab', capacity: 45, facilities: ['Projector'], isArchived: false });
    const res = await request(app).get('/api/venues').set(auth(organizer.token));
    expect(res.status).toBe(200);
    expect(res.body.venues.map((v) => v.name)).toEqual(expect.arrayContaining(['Lab 01', venue.name]));
  });

  test('same name in another case -> 409', async () => {
    const venue = await h.newVenue(app, admin);
    const res = await request(app)
      .post('/api/venues')
      .set(auth(admin))
      .send({ name: venue.name.toUpperCase(), type: 'hall', capacity: 10, location: 'Block A' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('A venue with this name already exists.');
  });

  test('capacity 0 -> 400 on the field', async () => {
    const res = await request(app)
      .post('/api/venues')
      .set(auth(admin))
      .send({ name: 'Tiny room', type: 'classroom', capacity: 0, location: 'Block A' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.capacity).toBe('must be at least 1');
  });

  test('only the Admin manages venues -> organizer 403, no token 401', async () => {
    const body = { name: 'Not allowed', type: 'hall', capacity: 10, location: 'Block A' };
    expect((await request(app).post('/api/venues').set(auth(organizer.token)).send(body)).status).toBe(403);
    expect((await request(app).post('/api/venues').send(body)).status).toBe(401);
  });

  test('venue with a future booking cannot be deleted -> 409; an unused one is deleted', async () => {
    const booked = await h.newVenue(app, admin);
    expect((await createEvent(organizer.token, eventData(booked.id))).status).toBe(201);
    const res = await request(app).delete(`/api/venues/${booked.id}`).set(auth(admin));
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/has 1 upcoming booking and cannot be deleted/);

    const unused = await h.newVenue(app, admin);
    const del = await request(app).delete(`/api/venues/${unused.id}`).set(auth(admin));
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ deleted: true });
  });

  test('capacity cannot drop below what an upcoming event needs -> 422', async () => {
    const venue = await h.newVenue(app, admin, { capacity: 100 });
    await createEvent(organizer.token, eventData(venue.id, { maxEntries: 20, maxTeamSize: 3 })); // 60 seats
    const res = await request(app).patch(`/api/venues/${venue.id}`).set(auth(admin)).send({ capacity: 50 });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/needs 60 seats/);
    const ok = await request(app).patch(`/api/venues/${venue.id}`).set(auth(admin)).send({ capacity: 60 });
    expect(ok.status).toBe(200);
    expect(ok.body.venue.capacity).toBe(60);
  });
});

describe('create event (FR-EV-01, FR-EV-02)', () => {
  test('valid form -> 201, DRAFT with one round "Main" in the same venue and time', async () => {
    const venue = await h.newVenue(app, admin);
    const res = await createEvent(organizer.token, eventData(venue.id));
    expect(res.status).toBe(201);
    const { event } = res.body;
    expect(event).toMatchObject({
      title: 'Speed Programming',
      status: 'draft',
      type: 'team',
      maxTeamSize: 3,
      fee: 1500,
      seatsNeeded: 60,
      organizer: { name: 'Sana Malik' },
    });
    expect(event.rounds).toHaveLength(1);
    expect(event.rounds[0]).toMatchObject({ name: 'Main', order: 1, venue: { id: venue.id, name: venue.name } });
    expect(new Date(event.rounds[0].startsAt)).toEqual(new Date(h.at(DAY, '09:00')));
    expect(new Date(event.rounds[0].endsAt)).toEqual(new Date(h.at(DAY, '12:00')));
  });

  test('end before start -> 400 on endsAt', async () => {
    const venue = await h.newVenue(app, admin);
    const res = await createEvent(organizer.token, eventData(venue.id, { endsAt: h.at(DAY, '08:00') }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.endsAt).toBe('must be after the start time');
  });

  test('max team size 12 -> 400', async () => {
    const venue = await h.newVenue(app, admin);
    const res = await createEvent(organizer.token, eventData(venue.id, { maxTeamSize: 12 }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.maxTeamSize).toBe('must be at most 10');
  });

  test('a start in the past, negative fee and min > max are all reported', async () => {
    const venue = await h.newVenue(app, admin);
    const res = await createEvent(
      organizer.token,
      eventData(venue.id, { startsAt: '2020-01-01T09:00:00+05:00', fee: -5, minTeamSize: 4, maxTeamSize: 3 })
    );
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields).toMatchObject({
      startsAt: 'must be in the future',
      fee: 'cannot be negative',
      maxTeamSize: 'must be at least the minimum team size',
    });
  });

  test('individual events drop team sizes', async () => {
    const venue = await h.newVenue(app, admin);
    const res = await createEvent(
      organizer.token,
      eventData(venue.id, { title: 'Quiz', type: 'individual', maxEntries: 40, minTeamSize: 2, maxTeamSize: 3 })
    );
    expect(res.status).toBe(201);
    expect(res.body.event).toMatchObject({ type: 'individual', minTeamSize: null, maxTeamSize: null, seatsNeeded: 40 });
  });

  test('participant -> 403; no token -> 401', async () => {
    const venue = await h.newVenue(app, admin);
    expect((await createEvent(participant.token, eventData(venue.id))).status).toBe(403);
    expect((await request(app).post('/api/events').send(eventData(venue.id))).status).toBe(401);
  });

  test('unknown venue -> 400 on venueId', async () => {
    const res = await createEvent(organizer.token, eventData(999999));
    expect(res.status).toBe(400);
    expect(res.body.error.details.field).toBe('venueId');
  });
});

describe('venue clash and capacity (FR-EV-03, FR-EV-04)', () => {
  test('overlap -> 409 naming the clash; back-to-back -> 201', async () => {
    const venue = await h.newVenue(app, admin, { name: `Lab 01 copy ${Date.now()}` });
    expect((await createEvent(organizer.token, eventData(venue.id))).status).toBe(201);

    const clash = await createEvent(
      otherOrganizer.token,
      eventData(venue.id, { title: 'Hackathon', startsAt: h.at(DAY, '10:00'), endsAt: h.at(DAY, '13:00') })
    );
    expect(clash.status).toBe(409);
    expect(clash.body.error.message).toBe(`${venue.name} is booked 09:00–12:00 on 12 Mar 2030 by Speed Programming.`);
    expect(clash.body.error.details.clash).toMatchObject({ eventTitle: 'Speed Programming', roundName: 'Main' });

    const next = await createEvent(
      otherOrganizer.token,
      eventData(venue.id, { title: 'Hackathon', startsAt: h.at(DAY, '12:00'), endsAt: h.at(DAY, '13:00') })
    );
    expect(next.status).toBe(201);
  });

  test('venue 60 seats, 30 teams × 4 -> 422', async () => {
    const venue = await h.newVenue(app, admin, { capacity: 60 });
    const res = await createEvent(organizer.token, eventData(venue.id, { maxEntries: 30, maxTeamSize: 4 }));
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe(`${venue.name} seats 60, but this event needs 120 (30 teams × 4).`);
  });

  test('exactly full is allowed (60 seats, 20 teams × 3)', async () => {
    const venue = await h.newVenue(app, admin, { capacity: 60 });
    expect((await createEvent(organizer.token, eventData(venue.id))).status).toBe(201);
  });
});

describe('rounds and criteria (FR-EV-05)', () => {
  let venue;
  let event;

  beforeEach(async () => {
    venue = await h.newVenue(app, admin, { capacity: 100 });
    const res = await createEvent(
      organizer.token,
      eventData(venue.id, { startsAt: h.at(DAY, '09:00'), endsAt: h.at(DAY, '18:00') })
    );
    event = res.body.event;
  });

  const addRound = (token, body) => request(app).post(`/api/events/${event.id}/rounds`).set(auth(token)).send(body);
  const criteria = [
    { name: 'Correctness', maxMarks: 50, weight: 50 },
    { name: 'Speed', maxMarks: 30, weight: 30 },
    { name: 'Code quality', maxMarks: 20, weight: 20 },
  ];

  test('a round with criteria weighing 100 -> 201, numbered 2', async () => {
    const other = await h.newVenue(app, admin, { capacity: 100 });
    const res = await addRound(organizer.token, {
      name: 'Final',
      venueId: other.id,
      startsAt: h.at(DAY, '14:00'),
      endsAt: h.at(DAY, '17:00'),
      criteria,
    });
    expect(res.status).toBe(201);
    const final = res.body.event.rounds.find((r) => r.name === 'Final');
    expect(final.order).toBe(2);
    expect(final.criteria.map((c) => [c.name, c.weight])).toEqual([
      ['Correctness', 50],
      ['Speed', 30],
      ['Code quality', 20],
    ]);
  });

  test('weights 40 + 25 + 20 = 85 -> 422', async () => {
    const other = await h.newVenue(app, admin, { capacity: 100 });
    const res = await addRound(organizer.token, {
      name: 'Final',
      venueId: other.id,
      startsAt: h.at(DAY, '14:00'),
      endsAt: h.at(DAY, '17:00'),
      criteria: [
        { name: 'A', maxMarks: 10, weight: 40 },
        { name: 'B', maxMarks: 10, weight: 25 },
        { name: 'C', maxMarks: 10, weight: 20 },
      ],
    });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('Criteria weights must add up to 100; these add up to 85.');
  });

  test('round outside the event window -> 400', async () => {
    const other = await h.newVenue(app, admin, { capacity: 100 });
    const res = await addRound(organizer.token, {
      name: 'Late',
      venueId: other.id,
      startsAt: h.at(DAY, '17:00'),
      endsAt: h.at(DAY, '19:00'),
    });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/Rounds must lie inside the event's time window/);
  });

  test('a round that clashes with the event\'s own Main round -> 409', async () => {
    const res = await addRound(organizer.token, {
      name: 'Semi-final',
      venueId: venue.id,
      startsAt: h.at(DAY, '10:00'),
      endsAt: h.at(DAY, '11:00'),
    });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/is booked 09:00–18:00 on 12 Mar 2030 by Speed Programming/);
  });

  test('another organizer adds a round to my event -> 403', async () => {
    const other = await h.newVenue(app, admin, { capacity: 100 });
    const res = await addRound(otherOrganizer.token, {
      name: 'Sneaky',
      venueId: other.id,
      startsAt: h.at(DAY, '14:00'),
      endsAt: h.at(DAY, '15:00'),
    });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You can only change your own events.');
  });

  test('round in a venue too small for the event -> 422', async () => {
    const small = await h.newVenue(app, admin, { capacity: 30 });
    const res = await addRound(organizer.token, {
      name: 'Final',
      venueId: small.id,
      startsAt: h.at(DAY, '14:00'),
      endsAt: h.at(DAY, '15:00'),
    });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/seats 30, but this event needs 60/);
  });
});

describe('viewing events', () => {
  test('a draft is hidden from visitors and other organizers but shown to its organizer', async () => {
    const venue = await h.newVenue(app, admin);
    const { body } = await createEvent(organizer.token, eventData(venue.id));
    const id = body.event.id;
    expect((await request(app).get(`/api/events/${id}`)).status).toBe(404);
    expect((await request(app).get(`/api/events/${id}`).set(auth(otherOrganizer.token))).status).toBe(404);
    const own = await request(app).get(`/api/events/${id}`).set(auth(organizer.token));
    expect(own.status).toBe(200);
    expect(own.body.event.status).toBe('draft');
    expect((await request(app).get(`/api/events/${id}`).set(auth(admin))).status).toBe(200);
  });

  test('drafts are not in the public list', async () => {
    const venue = await h.newVenue(app, admin);
    const title = `Hidden draft ${Date.now()}`;
    await createEvent(organizer.token, eventData(venue.id, { title }));
    const res = await request(app).get('/api/events').query({ q: title });
    expect(res.status).toBe(200);
    expect(res.body.events).toEqual([]);
  });

  test('bad category filter -> 400', async () => {
    const res = await request(app).get('/api/events').query({ category: 'sports' });
    expect(res.status).toBe(400);
  });
});
