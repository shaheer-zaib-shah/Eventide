// Module 5 API: judges, scoring, leaderboards, publishing and results
// (FR-JDG-01..06, UC-08, UC-09, UC-10).
const request = require('supertest');
const h = require('../../tests/helpers');

const { app, container } = h.buildTestApp();
const db = container.db;
const auth = (token) => ({ Authorization: `Bearer ${token}` });

let admin;
let organizer;
let otherOrganizer;
let judgeA;
let judgeB;
let venue;

afterAll(() => db.end());

beforeAll(async () => {
  admin = { token: await h.adminToken(app) };
  organizer = await h.staffAccount(app, admin.token, 'organizer', 'Sana Malik');
  otherOrganizer = await h.staffAccount(app, admin.token, 'organizer', 'Bilal Ahmed');
  judgeA = await h.staffAccount(app, admin.token, 'judge', 'Dr. Imran Qureshi');
  judgeB = await h.staffAccount(app, admin.token, 'judge', 'Ms. Ayesha Siddiqui');
  venue = await h.newVenue(app, admin.token, { capacity: 500 });
});

async function participant(fullName) {
  const user = await h.signUp(app, h.participantData({ fullName }));
  const token = container.helpers.tokenService.issue({ getId: () => user.id, getRole: () => 'participant' });
  return { ...user, token };
}

let dayCount = 0;

// A free individual event with one round (Idea 10 pts 60%, Demo 5 pts 40%),
// three confirmed participants, and the given status.
async function judgedEvent({ status = 'ongoing', names = ['Ali Raza', 'Sara Khan', 'Omar Farooq'] } = {}) {
  dayCount += 1;
  const day = new Date(Date.UTC(2031, 2, 1) + dayCount * 86400000).toISOString().slice(0, 10);
  const created = await request(app)
    .post('/api/events')
    .set(auth(organizer.token))
    .send({ title: 'Judged Pitch', category: 'business', type: 'individual', maxEntries: 10, fee: 0, prizePool: 0, venueId: venue.id, startsAt: h.at(day, '09:00'), endsAt: h.at(day, '12:00') });
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  const event = created.body.event;
  const roundId = event.rounds[0].id;
  await request(app)
    .put(`/api/events/${event.id}/rounds/${roundId}/criteria`)
    .set(auth(organizer.token))
    .send({ criteria: [{ name: 'Idea', maxMarks: 10, weight: 60 }, { name: 'Demo', maxMarks: 5, weight: 40 }] });
  await request(app).patch(`/api/events/${event.id}/status`).set(auth(organizer.token)).send({ status: 'published' });
  const people = [];
  for (const name of names) {
    const p = await participant(name);
    const res = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(p.token)).send({});
    people.push({ ...p, registrationId: res.body.registration.id });
  }
  if (status === 'ongoing') await request(app).patch(`/api/events/${event.id}/status`).set(auth(organizer.token)).send({ status: 'ongoing' });
  const full = await request(app).get(`/api/events/${event.id}`).set(auth(organizer.token));
  const [idea, demo] = full.body.event.rounds[0].criteria;
  return { event, roundId, people, idea, demo };
}

const assign = (who, roundId, judgeId) => request(app).post(`/api/rounds/${roundId}/judges`).set(auth(who.token)).send({ judgeId });
const score = (who, roundId, registrationId, marks, feedback) =>
  request(app).put(`/api/rounds/${roundId}/scores/${registrationId}`).set(auth(who.token)).send({ marks, feedback });
const publish = (who, roundId) => request(app).post(`/api/rounds/${roundId}/publish`).set(auth(who.token));

describe('assign judges (FR-JDG-01)', () => {
  test('organizer assigns a judge once; duplicates 409; non-judges 422; other organizers 403; participants 403', async () => {
    const { roundId, event, people } = await judgedEvent();
    const ok = await assign(organizer, roundId, judgeA.user.id);
    expect(ok.status).toBe(201);
    expect(ok.body.rounds[0].judges).toEqual([expect.objectContaining({ judgeId: judgeA.user.id, name: 'Dr. Imran Qureshi', sheetsDone: 0 })]);
    expect(ok.body.rounds[0]).toMatchObject({ entries: 3, scoredEntries: 0, resultsPublished: false });

    expect((await assign(organizer, roundId, judgeA.user.id)).status).toBe(409);
    const notJudge = await assign(organizer, roundId, otherOrganizer.user.id);
    expect(notJudge.status).toBe(422);
    expect(notJudge.body.error.message).toBe('Only Judge accounts can be assigned to a round.');
    expect((await assign(otherOrganizer, roundId, judgeB.user.id)).status).toBe(403);
    expect((await assign(people[0], roundId, judgeB.user.id)).status).toBe(403);

    const view = await request(app).get(`/api/events/${event.id}/judging`).set(auth(organizer.token));
    expect(view.status).toBe(200);
    expect(view.body.rounds[0].judges).toHaveLength(1);
    const judges = await request(app).get('/api/judges').set(auth(organizer.token));
    expect(judges.body.judges.map((j) => j.id)).toEqual(expect.arrayContaining([judgeA.user.id, judgeB.user.id]));
  });
});

describe('score entries (FR-JDG-02, FR-JDG-03, UC-08)', () => {
  test('a judge sees only assigned rounds and confirmed entries; unassigned judge 403', async () => {
    const { roundId, event } = await judgedEvent();
    await assign(organizer, roundId, judgeA.user.id);
    const mine = await request(app).get('/api/judging/rounds').set(auth(judgeA.token));
    expect(mine.body.rounds).toEqual(expect.arrayContaining([expect.objectContaining({ id: roundId, event: expect.objectContaining({ id: event.id }), entries: 3, scored: 0 })]));
    const sheet = await request(app).get(`/api/rounds/${roundId}/sheet`).set(auth(judgeA.token));
    expect(sheet.status).toBe(200);
    expect(sheet.body).toMatchObject({ canScore: true, notice: null });
    expect(sheet.body.entries.map((e) => e.name).sort()).toEqual(['Ali Raza', 'Omar Farooq', 'Sara Khan']);
    expect((await request(app).get(`/api/rounds/${roundId}/sheet`).set(auth(judgeB.token))).status).toBe(403);
    expect((await score(judgeB, roundId, sheet.body.entries[0].registrationId, {}, '')).status).toBe(403);
  });

  test('marks outside 0..max -> 400 naming the criterion; a full sheet saves and can be changed', async () => {
    const { roundId, people, idea, demo } = await judgedEvent();
    await assign(organizer, roundId, judgeA.user.id);
    const bad = await score(judgeA, roundId, people[0].registrationId, { [idea.id]: 12, [demo.id]: 4 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toBe('Idea: marks must be between 0 and 10');
    const missing = await score(judgeA, roundId, people[0].registrationId, { [idea.id]: 8 });
    expect(missing.body.error.message).toBe('Demo: enter a mark');

    const saved = await score(judgeA, roundId, people[0].registrationId, { [idea.id]: 8, [demo.id]: 4 }, 'Clear idea.');
    expect(saved.status).toBe(200);
    expect(saved.body.total).toBe(8);
    const changed = await score(judgeA, roundId, people[0].registrationId, { [idea.id]: 9, [demo.id]: 4.5 }, 'Even better.');
    expect(changed.body.total).toBe(9);
    const sheet = await request(app).get(`/api/rounds/${roundId}/sheet`).set(auth(judgeA.token));
    const mine = sheet.body.entries.find((e) => e.registrationId === people[0].registrationId).sheet;
    expect(mine).toMatchObject({ feedback: 'Even better.', total: 9, marks: { [idea.id]: 9, [demo.id]: 4.5 } });
  });

  test('scoring waits until the event is ongoing', async () => {
    const { roundId, people, idea, demo } = await judgedEvent({ status: 'published' });
    await assign(organizer, roundId, judgeA.user.id);
    const res = await score(judgeA, roundId, people[0].registrationId, { [idea.id]: 8, [demo.id]: 4 });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('Scoring opens when the organizer marks the event as ongoing.');
  });
});

describe('leaderboard, publishing and results (FR-JDG-04..06, UC-09, UC-10)', () => {
  test('averages, shared ranks, privacy before publishing, locking, winners and own results', async () => {
    const { event, roundId, people, idea, demo } = await judgedEvent();
    const [ali, sara, omar] = people;
    await assign(organizer, roundId, judgeA.user.id);
    await assign(organizer, roundId, judgeB.user.id);
    await score(judgeA, roundId, ali.registrationId, { [idea.id]: 8, [demo.id]: 4 }, 'Strong idea.'); // 8.00
    await score(judgeB, roundId, ali.registrationId, { [idea.id]: 9, [demo.id]: 4.5 }, 'Great demo.'); // 9.00 -> 8.50
    await score(judgeA, roundId, sara.registrationId, { [idea.id]: 8.5, [demo.id]: 4.25 }); // 8.50
    await score(judgeA, roundId, omar.registrationId, { [idea.id]: 5, [demo.id]: 2.5 }); // 5.00

    // Before publishing: staff only.
    expect((await request(app).get(`/api/rounds/${roundId}/leaderboard`).set(auth(ali.token))).status).toBe(403);
    expect((await request(app).get(`/api/rounds/${roundId}/leaderboard`)).status).toBe(403);
    const staffView = await request(app).get(`/api/rounds/${roundId}/leaderboard`).set(auth(judgeB.token));
    expect(staffView.body.leaderboard.map((r) => [r.name, r.score, r.rank, r.judgesScored])).toEqual([
      ['Ali Raza', 8.5, 1, 2],
      ['Sara Khan', 8.5, 1, 1],
      ['Omar Farooq', 5, 3, 1],
    ]);
    expect((await request(app).get(`/api/registrations/${ali.registrationId}/results`).set(auth(ali.token))).body.rounds[0]).toEqual(
      expect.objectContaining({ resultsPublished: false })
    );
    const listBefore = await request(app).get('/api/leaderboards').set(auth(ali.token));
    expect(listBefore.body.events.find((e) => e.id === event.id)).toBeUndefined();

    // A judge who has scored stays; publishing is for the organizer of the event.
    expect((await request(app).delete(`/api/rounds/${roundId}/judges/${judgeB.user.id}`).set(auth(organizer.token))).status).toBe(409);
    expect((await publish(otherOrganizer, roundId)).status).toBe(403);
    expect((await publish(judgeA, roundId)).status).toBe(403);

    const published = await publish(organizer, roundId);
    expect(published.status).toBe(200);
    expect(published.body.winners.map((w) => [w.name, w.place, w.score])).toEqual([
      ['Ali Raza', 1, 8.5],
      ['Sara Khan', 1, 8.5],
      ['Omar Farooq', 3, 5],
    ]);
    expect(published.body.event.rounds[0].resultsPublished).toBe(true);

    // Locked.
    const late = await score(judgeA, roundId, omar.registrationId, { [idea.id]: 10, [demo.id]: 5 });
    expect(late.status).toBe(422);
    expect(late.body.error.message).toBe('Results of this round are published; scores are locked.');
    expect((await publish(organizer, roundId)).status).toBe(409);
    const criteria = await request(app)
      .put(`/api/events/${event.id}/rounds/${roundId}/criteria`)
      .set(auth(organizer.token))
      .send({ criteria: [{ name: 'All', maxMarks: 10, weight: 100 }] });
    expect(criteria.status).toBe(422);

    // Public now.
    expect((await request(app).get(`/api/rounds/${roundId}/leaderboard`)).status).toBe(200);
    const winners = await request(app).get(`/api/events/${event.id}/winners`);
    expect(winners.body.winners).toHaveLength(3);
    const listAfter = await request(app).get('/api/leaderboards').set(auth(ali.token));
    expect(listAfter.body.events.find((e) => e.id === event.id).rounds).toEqual([expect.objectContaining({ id: roundId, resultsPublished: true })]);

    // FR-JDG-06: own score per criterion, average, rank and feedback.
    const results = await request(app).get(`/api/registrations/${ali.registrationId}/results`).set(auth(ali.token));
    expect(results.status).toBe(200);
    expect(results.body.place).toBe(1);
    expect(results.body.rounds[0]).toMatchObject({ resultsPublished: true, rank: 1, of: 3, score: 8.5, judgesScored: 2 });
    expect(results.body.rounds[0].criteria).toEqual([
      expect.objectContaining({ name: 'Idea', averageMarks: 8.5, maxMarks: 10, weight: 60 }),
      expect.objectContaining({ name: 'Demo', averageMarks: 4.25, maxMarks: 5, weight: 40 }),
    ]);
    expect(results.body.rounds[0].feedback.sort()).toEqual(['Great demo.', 'Strong idea.']);
    expect((await request(app).get(`/api/registrations/${ali.registrationId}/results`).set(auth(sara.token))).status).toBe(404);
  }, 120000);

  test('criteria cannot change once a judge has scored; publishing waits for an ongoing event', async () => {
    const scored = await judgedEvent();
    await assign(organizer, scored.roundId, judgeA.user.id);
    await score(judgeA, scored.roundId, scored.people[0].registrationId, { [scored.idea.id]: 8, [scored.demo.id]: 4 });
    const change = await request(app)
      .put(`/api/events/${scored.event.id}/rounds/${scored.roundId}/criteria`)
      .set(auth(organizer.token))
      .send({ criteria: [{ name: 'All', maxMarks: 10, weight: 100 }] });
    expect(change.status).toBe(409);
    expect(change.body.error.message).toBe('Judges have already scored this round, so its criteria can no longer change.');

    const early = await judgedEvent({ status: 'published' });
    const res = await publish(organizer, early.roundId);
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('Results can be published once the event is ongoing.');
  }, 120000);
});
