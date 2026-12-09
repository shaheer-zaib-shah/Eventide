const request = require('supertest');

const h = require('../../tests/helpers');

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
  paymentDetails: 'JazzCash 0300-1234567 (Sana Malik)',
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

describe('payment details (Module 4)', () => {
  test('a paid event without payment details cannot be published; with them they show on the event', async () => {
    const venue = await h.newVenue(app, admin);
    const { body } = await createEvent(organizer.token, eventData(venue.id, { paymentDetails: '' }));
    const refused = await request(app).patch(`/api/events/${body.event.id}/status`).set(auth(organizer.token)).send({ status: 'published' });
    expect(refused.status).toBe(422);
    expect(refused.body.error).toMatchObject({ details: { field: 'paymentDetails' } });

    const edited = await request(app).patch(`/api/events/${body.event.id}`).set(auth(organizer.token)).send({ paymentDetails: 'EasyPaisa 0345-7654321' });
    expect(edited.status).toBe(200);
    expect((await request(app).patch(`/api/events/${body.event.id}/status`).set(auth(organizer.token)).send({ status: 'published' })).status).toBe(200);
    const shown = await request(app).get(`/api/events/${body.event.id}`);
    expect(shown.body.event.paymentDetails).toBe('EasyPaisa 0345-7654321');

    const cleared = await request(app).patch(`/api/events/${body.event.id}`).set(auth(organizer.token)).send({ paymentDetails: '' });
    expect(cleared.status).toBe(422);
  });

  test('a free event is published without payment details', async () => {
    const venue = await h.newVenue(app, admin);
    const { body } = await createEvent(organizer.token, eventData(venue.id, { fee: 0, paymentDetails: '' }));
    expect((await request(app).patch(`/api/events/${body.event.id}/status`).set(auth(organizer.token)).send({ status: 'published' })).status).toBe(200);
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

describe('editing events (FR-EV-06)', () => {
  let venue;
  let event;
  const patch = (token, body, id = event.id) => request(app).patch(`/api/events/${id}`).set(auth(token)).send(body);

  beforeEach(async () => {
    venue = await h.newVenue(app, admin, { capacity: 80 });
    event = (await createEvent(organizer.token, eventData(venue.id))).body.event;
  });

  test('Organizer B edits A\'s event -> 403', async () => {
    const res = await patch(otherOrganizer.token, { title: 'Taken over' });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You can only change your own events.');
  });

  test('new times move the single Main round with the event', async () => {
    const res = await patch(organizer.token, { startsAt: h.at(DAY, '13:00'), endsAt: h.at(DAY, '16:00') });
    expect(res.status).toBe(200);
    expect(new Date(res.body.event.startsAt)).toEqual(new Date(h.at(DAY, '13:00')));
    expect(new Date(res.body.event.rounds[0].startsAt)).toEqual(new Date(h.at(DAY, '13:00')));
    expect(new Date(res.body.event.rounds[0].endsAt)).toEqual(new Date(h.at(DAY, '16:00')));
  });

  test('a time change re-runs the clash check -> 409', async () => {
    await createEvent(
      otherOrganizer.token,
      eventData(venue.id, { title: 'Robo Race', startsAt: h.at(DAY, '14:00'), endsAt: h.at(DAY, '17:00') })
    );
    const res = await patch(organizer.token, { startsAt: h.at(DAY, '13:00'), endsAt: h.at(DAY, '16:00') });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(`${venue.name} is booked 14:00–17:00 on 12 Mar 2030 by Robo Race.`);
  });

  test('more teams than the venue can seat -> 422', async () => {
    const res = await patch(organizer.token, { maxEntries: 30 }); // 30 × 3 = 90 > 80
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe(`${venue.name} seats 80, but this event needs 90 (30 teams × 3).`);
  });

  test('shrinking the window past a later round -> 400', async () => {
    await patch(organizer.token, { endsAt: h.at(DAY, '18:00') }); // window and Main both become 09:00–18:00
    const other = await h.newVenue(app, admin, { capacity: 80 });
    const withFinal = await request(app)
      .post(`/api/events/${event.id}/rounds`)
      .set(auth(organizer.token))
      .send({ name: 'Final', venueId: other.id, startsAt: h.at(DAY, '16:00'), endsAt: h.at(DAY, '18:00') });
    expect(withFinal.status).toBe(201);
    const res = await patch(organizer.token, { endsAt: h.at(DAY, '17:00') });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/Round "Final" .* would fall outside the new event times/);
  });

  test('fee and team type are fixed once published -> 422', async () => {
    expect((await request(app).patch(`/api/events/${event.id}/status`).set(auth(organizer.token)).send({ status: 'published' })).status).toBe(200);
    const res = await patch(organizer.token, { fee: 2000 });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('fee can only be changed while the event is a draft.');
    expect((await patch(organizer.token, { title: 'Speed Programming 2030' })).status).toBe(200);
  });

  test('a draft may switch from team to individual', async () => {
    const res = await patch(organizer.token, { type: 'individual', maxEntries: 50 });
    expect(res.status).toBe(200);
    expect(res.body.event).toMatchObject({ type: 'individual', minTeamSize: null, maxTeamSize: null, seatsNeeded: 50 });
  });
});

describe('status flow (FR-EV-10) and browsing (FR-EV-07)', () => {
  const setStatus = (token, id, status) =>
    request(app).patch(`/api/events/${id}/status`).set(auth(token)).send({ status });

  test('publish -> listed publicly; filter by category shows only that category', async () => {
    const venue = await h.newVenue(app, admin, { capacity: 200 });
    const title = `Valorant Cup ${Date.now()}`;
    const { body } = await createEvent(
      organizer.token,
      eventData(venue.id, { title, category: 'gaming', maxEntries: 16, minTeamSize: 5, maxTeamSize: 5 })
    );
    const published = await setStatus(organizer.token, body.event.id, 'published');
    expect(published.status).toBe(200);
    expect(published.body.event).toMatchObject({ status: 'published', registrationOpen: true });

    const gaming = await request(app).get('/api/events').query({ category: 'gaming' });
    expect(gaming.status).toBe(200);
    expect(gaming.body.events.length).toBeGreaterThan(0);
    expect(gaming.body.events.every((e) => e.category === 'gaming')).toBe(true);
    expect(gaming.body.events.map((e) => e.title)).toContain(title);
    expect(gaming.body.events.find((e) => e.title === title)).toMatchObject({
      entriesLeft: 16,
      maxEntries: 16,
      venue: { name: venue.name, others: 0 },
    });

    const tech = await request(app).get('/api/events').query({ category: 'tech', q: title });
    expect(tech.body.events).toEqual([]);

    const search = await request(app).get('/api/events').query({ q: title.slice(0, 12).toLowerCase() });
    expect(search.body.events.map((e) => e.title)).toContain(title);

    expect((await request(app).get(`/api/events/${body.event.id}`)).status).toBe(200); // public now
  });

  test('draft -> completed is not a valid step -> 422', async () => {
    const venue = await h.newVenue(app, admin);
    const { body } = await createEvent(organizer.token, eventData(venue.id));
    const res = await setStatus(organizer.token, body.event.id, 'completed');
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('A draft event cannot be changed to completed.');
  });

  test('full flow published -> ongoing -> completed; then no more changes', async () => {
    const venue = await h.newVenue(app, admin);
    const { body } = await createEvent(organizer.token, eventData(venue.id));
    for (const status of ['published', 'ongoing', 'completed']) {
      expect((await setStatus(organizer.token, body.event.id, status)).status).toBe(200);
    }
    const edit = await request(app).patch(`/api/events/${body.event.id}`).set(auth(organizer.token)).send({ title: 'Late edit' });
    expect(edit.status).toBe(422);
    expect(edit.body.error.message).toBe('This event is completed and can no longer be changed.');
  });

  test('cancelling frees the venue slot for another event', async () => {
    const venue = await h.newVenue(app, admin);
    const { body } = await createEvent(organizer.token, eventData(venue.id));
    expect((await createEvent(otherOrganizer.token, eventData(venue.id, { title: 'Second try' }))).status).toBe(409);
    expect((await setStatus(organizer.token, body.event.id, 'cancelled')).status).toBe(200);
    expect((await createEvent(otherOrganizer.token, eventData(venue.id, { title: 'Second try' }))).status).toBe(201);
  });

  test('another organizer cannot publish my event -> 403; participant -> 403', async () => {
    const venue = await h.newVenue(app, admin);
    const { body } = await createEvent(organizer.token, eventData(venue.id));
    expect((await setStatus(otherOrganizer.token, body.event.id, 'published')).status).toBe(403);
    expect((await setStatus(participant.token, body.event.id, 'published')).status).toBe(403);
  });

  test('My events lists only my own events, drafts included', async () => {
    const venue = await h.newVenue(app, admin);
    const mineTitle = `Mine ${Date.now()}`;
    const theirsTitle = `Theirs ${Date.now()}`;
    await createEvent(organizer.token, eventData(venue.id, { title: mineTitle }));
    await createEvent(
      otherOrganizer.token,
      eventData(venue.id, { title: theirsTitle, startsAt: h.at(DAY, '13:00'), endsAt: h.at(DAY, '15:00') })
    );
    const res = await request(app).get('/api/events/mine').set(auth(organizer.token));
    expect(res.status).toBe(200);
    const titles = res.body.events.map((e) => e.title);
    expect(titles).toContain(mineTitle);
    expect(titles).not.toContain(theirsTitle);
    const all = await request(app).get('/api/events/mine').set(auth(admin));
    expect(all.body.events.map((e) => e.title)).toEqual(expect.arrayContaining([mineTitle, theirsTitle]));
  });
});

describe('changing rounds and criteria', () => {
  let venue;
  let event;
  let final;

  beforeEach(async () => {
    venue = await h.newVenue(app, admin, { capacity: 100 });
    event = (
      await createEvent(organizer.token, eventData(venue.id, { startsAt: h.at(DAY, '09:00'), endsAt: h.at(DAY, '18:00') }))
    ).body.event;
    const other = await h.newVenue(app, admin, { capacity: 100 });
    const res = await request(app)
      .post(`/api/events/${event.id}/rounds`)
      .set(auth(organizer.token))
      .send({ name: 'Final', venueId: other.id, startsAt: h.at(DAY, '14:00'), endsAt: h.at(DAY, '16:00') });
    final = res.body.event.rounds.find((r) => r.name === 'Final');
  });

  const roundUrl = (round = final) => `/api/events/${event.id}/rounds/${round.id}`;

  test('moving a round into a booked venue -> 409; to a free time -> 200', async () => {
    const clash = await request(app)
      .patch(roundUrl())
      .set(auth(organizer.token))
      .send({ venueId: venue.id }); // Main uses this venue all day
    expect(clash.status).toBe(409);
    expect(clash.body.error.message).toMatch(/is booked 09:00–18:00 on 12 Mar 2030 by Speed Programming/);

    const moved = await request(app)
      .patch(roundUrl())
      .set(auth(organizer.token))
      .send({ startsAt: h.at(DAY, '15:00'), endsAt: h.at(DAY, '17:00') });
    expect(moved.status).toBe(200);
    const round = moved.body.event.rounds.find((r) => r.id === final.id);
    expect(new Date(round.startsAt)).toEqual(new Date(h.at(DAY, '15:00')));
  });

  test('criteria: 85 -> 422; 100 -> saved in order', async () => {
    const bad = await request(app)
      .put(`${roundUrl()}/criteria`)
      .set(auth(organizer.token))
      .send({ criteria: [{ name: 'Design', maxMarks: 10, weight: 85 }] });
    expect(bad.status).toBe(422);
    const ok = await request(app)
      .put(`${roundUrl()}/criteria`)
      .set(auth(organizer.token))
      .send({
        criteria: [
          { name: 'Design', maxMarks: 10, weight: 60 },
          { name: 'Demo', maxMarks: 10, weight: 40 },
        ],
      });
    expect(ok.status).toBe(200);
    const round = ok.body.event.rounds.find((r) => r.id === final.id);
    expect(round.criteria.map((c) => c.name)).toEqual(['Design', 'Demo']);
  });

  test('two criteria with one name -> 400', async () => {
    const res = await request(app)
      .put(`${roundUrl()}/criteria`)
      .set(auth(organizer.token))
      .send({
        criteria: [
          { name: 'Demo', maxMarks: 10, weight: 50 },
          { name: 'demo', maxMarks: 10, weight: 50 },
        ],
      });
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields['criteria.1.name']).toBe('is used twice');
  });

  test('deleting rounds: a draft may drop a round but must keep one', async () => {
    const res = await request(app).delete(roundUrl()).set(auth(organizer.token));
    expect(res.status).toBe(200);
    expect(res.body.event.rounds).toHaveLength(1);
    const last = await request(app).delete(roundUrl(res.body.event.rounds[0])).set(auth(organizer.token));
    expect(last.status).toBe(422);
    expect(last.body.error.message).toBe('An event needs at least one round.');
  });

  test('unknown round -> 404', async () => {
    const res = await request(app).delete(`/api/events/${event.id}/rounds/999999`).set(auth(organizer.token));
    expect(res.status).toBe(404);
  });
});

describe('venue timeline (FR-EV-09)', () => {
  test('shows every round booked on that date, per venue', async () => {
    const venue = await h.newVenue(app, admin, { capacity: 100 });
    const date = '2030-04-02';
    await createEvent(
      organizer.token,
      eventData(venue.id, { title: 'Morning Quiz', startsAt: h.at(date, '09:00'), endsAt: h.at(date, '11:00') })
    );
    await createEvent(
      otherOrganizer.token,
      eventData(venue.id, { title: 'Afternoon Hack', startsAt: h.at(date, '13:00'), endsAt: h.at(date, '17:00') })
    );
    await createEvent(
      organizer.token,
      eventData(venue.id, { title: 'Next day', startsAt: h.at('2030-04-03', '09:00'), endsAt: h.at('2030-04-03', '10:00') })
    );

    const res = await request(app).get('/api/venues/schedule').query({ date }).set(auth(organizer.token));
    expect(res.status).toBe(200);
    const lane = res.body.venues.find((l) => l.venue.id === venue.id);
    expect(lane.rounds.map((r) => r.eventTitle)).toEqual(['Morning Quiz', 'Afternoon Hack']);
    expect(res.body.venues.some((l) => l.venue.name === 'Lab 01')).toBe(true); // empty lanes are listed too
  });

  test('participant -> 403; bad date -> 400', async () => {
    expect((await request(app).get('/api/venues/schedule').query({ date: '2030-04-02' }).set(auth(participant.token))).status).toBe(403);
    expect((await request(app).get('/api/venues/schedule').query({ date: '02/04/2030' }).set(auth(organizer.token))).status).toBe(400);
  });
});

