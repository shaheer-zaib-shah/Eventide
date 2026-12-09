// Module 6 API: event chat (FR-CHAT-01..10, UC-11, UC-12).
const request = require('supertest');
const h = require('../../tests/helpers');

const { app, container } = h.buildTestApp();
const db = container.db;
const auth = (token) => ({ Authorization: `Bearer ${token}` });

let admin;
let organizer;
let otherOrganizer;
let judge;
let venue;

afterAll(() => db.end());

beforeAll(async () => {
  admin = { token: await h.adminToken(app) };
  organizer = await h.staffAccount(app, admin.token, 'organizer', 'Sana Malik');
  otherOrganizer = await h.staffAccount(app, admin.token, 'organizer', 'Bilal Ahmed');
  judge = await h.staffAccount(app, admin.token, 'judge', 'Dr. Imran Qureshi');
  venue = await h.newVenue(app, admin.token, { capacity: 500 });
});

async function participant(fullName) {
  const user = await h.signUp(app, h.participantData({ fullName }));
  const token = container.helpers.tokenService.issue({ getId: () => user.id, getRole: () => 'participant' });
  return { ...user, token };
}

let dayCount = 0;

// A published individual event; fee 0 confirms registrations at once.
async function chatEvent({ fee = 0, names = ['Ali Raza', 'Sara Khan'], publish = true } = {}) {
  dayCount += 1;
  const day = new Date(Date.UTC(2032, 5, 1) + dayCount * 86400000).toISOString().slice(0, 10);
  const created = await request(app)
    .post('/api/events')
    .set(auth(organizer.token))
    .send({ title: 'Chat Hackathon', category: 'tech', type: 'individual', maxEntries: 20, fee, prizePool: 0, venueId: venue.id, startsAt: h.at(day, '09:00'), endsAt: h.at(day, '17:00'), paymentDetails: fee ? 'Bank: Meezan, Acct 0123' : undefined });
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  const event = created.body.event;
  if (publish) await request(app).patch(`/api/events/${event.id}/status`).set(auth(organizer.token)).send({ status: 'published' });
  const people = [];
  for (const name of names) {
    const p = await participant(name);
    const res = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(p.token)).send({});
    people.push({ ...p, registrationId: res.body.registration?.id });
  }
  return { event, people };
}

const open = (who, eventId, query = '') => request(app).get(`/api/events/${eventId}/chat${query}`).set(auth(who.token));
const send = (who, eventId, body) => request(app).post(`/api/events/${eventId}/chat`).set(auth(who.token)).send({ body });
const setStatus = (eventId, status) => request(app).patch(`/api/events/${eventId}/status`).set(auth(organizer.token)).send({ status });

describe('who may chat (FR-CHAT-01, FR-CHAT-02, BR-15)', () => {
  test('confirmed participants, the organizer, assigned judges and admins get the chat; others 403', async () => {
    const { event, people } = await chatEvent();
    await request(app).post(`/api/rounds/${event.rounds[0].id}/judges`).set(auth(organizer.token)).send({ judgeId: judge.user.id });
    for (const who of [people[0], organizer, judge, admin]) {
      const res = await open(who, event.id);
      expect(res.status).toBe(200);
      expect(res.body.chat).toMatchObject({ readOnly: false, event: expect.objectContaining({ id: event.id, title: 'Chat Hackathon' }) });
    }
    const outsider = await open(otherOrganizer, event.id);
    expect(outsider.status).toBe(403);
    expect(outsider.body.error.message).toBe('You can chat only in events you are confirmed in.');
    expect((await request(app).get(`/api/events/${event.id}/chat`)).status).toBe(401);
    expect((await open(organizer, 999999)).status).toBe(404);

    const members = await request(app).get(`/api/events/${event.id}/chat/members`).set(auth(people[1].token));
    expect(members.body.members.organizers).toEqual([expect.objectContaining({ name: 'Sana Malik' })]);
    expect(members.body.members.judges).toEqual([expect.objectContaining({ name: 'Dr. Imran Qureshi' })]);
    expect(members.body.members.participants.map((p) => p.name).sort()).toEqual(['Ali Raza', 'Sara Khan']);
  });

  test('a pending-payment participant gets 403; after verification 200', async () => {
    const { event, people } = await chatEvent({ fee: 500, names: ['Pending Pervez'] });
    expect((await open(people[0], event.id)).status).toBe(403);
    // Module 4 verifies payments; here the outcome is set directly.
    await db.query(`UPDATE registrations SET status = 'confirmed', hold_expires_at = NULL WHERE registration_id = $1`, [people[0].registrationId]);
    expect((await open(people[0], event.id)).status).toBe(200);
  });

  test('a draft event has no chat yet', async () => {
    const { event } = await chatEvent({ publish: false, names: [] });
    const res = await open(organizer, event.id);
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('The chat opens when the event is published.');
  });
});

describe('sending (UC-11, FR-CHAT-03, FR-CHAT-08, FR-CHAT-10)', () => {
  test('empty and 1001 characters are 400; a valid message reaches the other members', async () => {
    const { event, people } = await chatEvent();
    const [ali, sara] = people;
    const empty = await send(ali, event.id, '   ');
    expect(empty.status).toBe(400);
    expect(empty.body.error.message).toBe('Type a message before sending.');
    expect((await send(ali, event.id, 'x'.repeat(1001))).status).toBe(400);
    expect((await request(app).post(`/api/events/${event.id}/chat`).set(auth(ali.token)).send({})).status).toBe(400);

    const sent = await send(ali, event.id, '  Is Wi-Fi available inside?  ');
    expect(sent.status).toBe(201);
    expect(sent.body.message).toMatchObject({ body: 'Is Wi-Fi available inside?', mine: true, sender: { name: 'Ali Raza', badge: null, teamName: null } });
    const fromOrganizer = await send(organizer, event.id, 'Yes, the password is on the board.');
    expect(fromOrganizer.body.message.sender.badge).toBe('ORGANIZER');

    const seen = await open(sara, event.id);
    expect(seen.body.messages.map((m) => m.body)).toEqual(['Is Wi-Fi available inside?', 'Yes, the password is on the board.']);
    expect(seen.body.messages[0].mine).toBe(false);
  });

  test('HTML is stored and returned as plain text', async () => {
    const { event, people } = await chatEvent({ names: ['Ali Raza'] });
    await send(people[0], event.id, '<script>alert(1)</script>');
    const res = await open(people[0], event.id);
    expect(res.body.messages[0].body).toBe('<script>alert(1)</script>');
  });

  test('the 6th message in 10 s is 429 "You are sending messages too fast"', async () => {
    const { event, people } = await chatEvent({ names: ['Fast Fahad'] });
    for (let i = 1; i <= 5; i += 1) expect((await send(people[0], event.id, `message ${i}`)).status).toBe(201);
    const sixth = await send(people[0], event.id, 'message 6');
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.message).toBe('You are sending messages too fast');
    expect((await send(organizer, event.id, 'others can still post')).status).toBe(201);
  });

  test('a completed event is read-only: send 422, history still readable', async () => {
    const { event, people } = await chatEvent({ names: ['Ali Raza'] });
    await send(people[0], event.id, 'see you there');
    await setStatus(event.id, 'ongoing');
    await setStatus(event.id, 'completed');
    const res = await send(people[0], event.id, 'too late');
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('This chat is read-only');
    const history = await open(people[0], event.id);
    expect(history.status).toBe(200);
    expect(history.body.chat.readOnly).toBe(true);
    expect(history.body.messages.map((m) => m.body)).toEqual(['see you there']);
  });
});

describe('paging and unread counts (FR-CHAT-04, FR-CHAT-10)', () => {
  test('120 messages: latest 50 first, then 50 more when scrolling up', async () => {
    const { event, people } = await chatEvent({ names: ['Ali Raza'] });
    await db.query(
      `INSERT INTO chat_messages (event_id, sender_id, body) SELECT $1, $2, 'message ' || g FROM generate_series(1, 120) g`,
      [event.id, organizer.user.id]
    );
    const first = await open(people[0], event.id);
    expect(first.body.messages).toHaveLength(50);
    expect(first.body.messages[0].body).toBe('message 71');
    expect(first.body.messages[49].body).toBe('message 120');
    expect(first.body.hasMore).toBe(true);
    const older = await open(people[0], event.id, `?before=${first.body.messages[0].id}`);
    expect(older.body.messages[0].body).toBe('message 21');
    expect(older.body.hasMore).toBe(true);
    expect((await open(people[0], event.id, '?before=abc')).status).toBe(400);
  }, 120000);

  test('a new message in a closed chat raises its unread count by 1; opening clears it', async () => {
    const { event, people } = await chatEvent();
    const [ali, sara] = people;
    const unread = async () => (await request(app).get('/api/chats').set(auth(ali.token))).body.chats.find((c) => c.eventId === event.id).unread;
    expect(await unread()).toBe(0);
    await send(sara, event.id, 'hello');
    expect(await unread()).toBe(1);
    await send(sara, event.id, 'anyone?');
    expect(await unread()).toBe(2);
    await send(ali, event.id, 'my own messages do not count');
    await open(ali, event.id);
    expect(await unread()).toBe(0);
    const others = (await request(app).get('/api/chats').set(auth(otherOrganizer.token))).body.chats;
    expect(others.find((c) => c.eventId === event.id)).toBeUndefined();
  }, 120000);
});

describe('deleting (UC-12, FR-CHAT-06, FR-CHAT-07)', () => {
  test("participant deleting another's message 403; organizer deletes and everyone sees \"Message removed\"", async () => {
    const { event, people } = await chatEvent();
    const [ali, sara] = people;
    const spam = (await send(sara, event.id, 'Selling my spot!!')).body.message;
    const mine = (await send(ali, event.id, 'oops typo')).body.message;

    const denied = await request(app).delete(`/api/chat/${spam.id}`).set(auth(ali.token));
    expect(denied.status).toBe(403);
    expect(denied.body.error.message).toBe('You can delete only your own messages.');

    const removed = await request(app).delete(`/api/chat/${spam.id}`).set(auth(organizer.token));
    expect(removed.status).toBe(200);
    expect(removed.body.message).toMatchObject({ deleted: true, body: null, sender: null });
    expect((await request(app).delete(`/api/chat/${mine.id}`).set(auth(ali.token))).status).toBe(200);

    const view = await open(sara, event.id);
    expect(view.body.messages.map((m) => m.deleted)).toEqual([true, true]);
    expect(view.body.messages.map((m) => m.body)).toEqual([null, null]);
    const kept = await db.query('SELECT body, deleted_by FROM chat_messages WHERE message_id = $1', [spam.id]);
    expect(kept.rows[0]).toEqual({ body: 'Selling my spot!!', deleted_by: organizer.user.id });
    expect((await request(app).delete('/api/chat/999999').set(auth(admin.token))).status).toBe(404);
  });
});
