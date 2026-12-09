// ChatService rules with fake repositories: membership, read-only chats, the
// 5-per-10-seconds limit, paging and deleting.
const ChatService = require('./ChatService');
const ChatMessage = require('../models/chat/ChatMessage');
const { SlidingWindowLimiter } = require('../middleware/rateLimit');
const { Admin, Organizer, Participant, Judge, Sponsor } = require('../models/users/roles');

const person = (Cls, id) => new Cls({ id, fullName: `User ${id}`, email: `u${id}@test.pk`, isActive: true });
const ORG = person(Organizer, 1);
const OTHER_ORG = person(Organizer, 2);
const ALI = person(Participant, 10);
const SARA = person(Participant, 11);
const PENDING = person(Participant, 12);
const JUDGE = person(Judge, 20);
const ADMIN = person(Admin, 30);
const SPONSOR = person(Sponsor, 40);

function setup({ status = 'ongoing', messages = [] } = {}) {
  const event = { id: 5, organizerId: ORG.getId(), status };
  const store = messages.map((m, i) => new ChatMessage({ id: i + 1, eventId: 5, sender: { id: m.sender, name: 'x', role: 'participant' }, body: m.body ?? 'hi', sentAt: 't', deletedAt: m.deletedAt ?? null }));
  const reads = [];
  const chatRepository = {
    memberContext: async (eventId, userId) => ({ hasConfirmedRegistration: [10, 11].includes(userId), isAssignedJudge: userId === 20 }),
    chatsFor: async () => [],
    page: async (eventId, { beforeId, limit }) => {
      const older = store.filter((m) => beforeId === null || m.id < beforeId);
      return { messages: older.slice(-limit), hasMore: older.length > limit };
    },
    findMessage: async (id) => store.find((m) => m.id === id) ?? null,
    add: async (eventId, senderId, body) => {
      const m = new ChatMessage({ id: store.length + 1, eventId, sender: { id: senderId, name: 'x', role: 'participant' }, body, sentAt: 't' });
      store.push(m);
      return m;
    },
    softDelete: async (id) => {
      const i = store.findIndex((m) => m.id === id);
      store[i] = new ChatMessage({ id, eventId: 5, sender: { id: 0, name: 'x', role: 'participant' }, body: 'gone', sentAt: 't', deletedAt: 'now' });
      return store[i];
    },
    markRead: async (eventId, userId, messageId) => reads.push([userId, messageId]),
    members: async () => ({ organizers: [], judges: [], participants: [] }),
  };
  const eventRepository = { findById: async (id) => (id === 5 ? event : null) };
  let clock = 0;
  const service = new ChatService({ chatRepository, eventRepository, chatLimiter: new SlidingWindowLimiter({ limit: 5, windowMs: 10_000 }), now: () => clock });
  return { service, store, reads, event, tick: (ms) => (clock += ms) };
}

const reject = (promise) => promise.then(() => null, (err) => err);

describe('membership (FR-CHAT-02, BR-15)', () => {
  test('confirmed participants, own organizer, assigned judges and admins may open the chat', async () => {
    const { service } = setup();
    for (const user of [ALI, ORG, JUDGE, ADMIN]) await expect(service.open(user, 5)).resolves.toMatchObject({ readOnly: false });
  });

  test('pending participants, other organizers and sponsors get 403', async () => {
    const { service } = setup();
    for (const user of [PENDING, OTHER_ORG, SPONSOR]) {
      const err = await reject(service.open(user, 5));
      expect(err.statusCode).toBe(403);
      expect(err.message).toBe('You can chat only in events you are confirmed in.');
    }
  });

  test('unknown event 404; a draft event has no chat yet', async () => {
    expect((await reject(setup().service.open(ALI, 99))).statusCode).toBe(404);
    const err = await reject(setup({ status: 'draft' }).service.open(ORG, 5));
    expect(err.statusCode).toBe(422);
    expect(err.message).toBe('The chat opens when the event is published.');
  });
});

describe('reading (FR-CHAT-04)', () => {
  test('120 messages: latest 50, then the 50 before, then the last 20', async () => {
    const { service, reads } = setup({ messages: Array.from({ length: 120 }, () => ({ sender: 11 })) });
    const first = await service.open(ALI, 5);
    expect(first.messages.map((m) => m.id)).toEqual(Array.from({ length: 50 }, (_, i) => 71 + i));
    expect(first.hasMore).toBe(true);
    expect(reads).toEqual([[10, 120]]);
    const second = await service.open(ALI, 5, { beforeId: 71 });
    expect(second.messages[0].id).toBe(21);
    expect(second.hasMore).toBe(true);
    const third = await service.open(ALI, 5, { beforeId: 21 });
    expect(third.messages).toHaveLength(20);
    expect(third.hasMore).toBe(false);
    expect(reads).toHaveLength(1); // older pages do not move the read mark
  });

  test('a completed event is read-only but its history stays visible (FR-CHAT-09)', async () => {
    const { service } = setup({ status: 'completed', messages: [{ sender: 11 }] });
    const chat = await service.open(ALI, 5);
    expect(chat).toMatchObject({ readOnly: true, canModerate: false });
    expect(chat.messages).toHaveLength(1);
  });
});

describe('sending (FR-CHAT-03, FR-CHAT-08, FR-CHAT-09)', () => {
  test('a member sends trimmed text', async () => {
    const { service } = setup();
    expect(await service.send(ALI, 5, '  Is Wi-Fi available?  ')).toMatchObject({ body: 'Is Wi-Fi available?', mine: true, deleted: false });
  });

  test('empty or 1001 characters is 400; a non-member is 403 first', async () => {
    const { service } = setup();
    expect((await reject(service.send(ALI, 5, '   '))).statusCode).toBe(400);
    expect((await reject(service.send(ALI, 5, 'x'.repeat(1001)))).statusCode).toBe(400);
    expect((await reject(service.send(PENDING, 5, ''))).statusCode).toBe(403);
  });

  test('the 6th message within 10 s is 429; after the window it is allowed again', async () => {
    const { service, tick } = setup();
    for (let i = 0; i < 5; i += 1) {
      await service.send(ALI, 5, `m${i}`);
      tick(1000);
    }
    const err = await reject(service.send(ALI, 5, 'too fast'));
    expect(err.statusCode).toBe(429);
    expect(err.message).toBe('You are sending messages too fast');
    expect(err.details.retryAfterSeconds).toBeGreaterThan(0);
    await expect(service.send(SARA, 5, 'other people are not limited')).resolves.toBeTruthy();
    tick(6000);
    await expect(service.send(ALI, 5, 'later')).resolves.toBeTruthy();
  });

  test('completed or cancelled event: 422 "This chat is read-only"', async () => {
    for (const status of ['completed', 'cancelled']) {
      const err = await reject(setup({ status }).service.send(ORG, 5, 'hello'));
      expect(err.statusCode).toBe(422);
      expect(err.message).toBe('This chat is read-only');
    }
  });
});

describe('deleting (FR-CHAT-06, FR-CHAT-07)', () => {
  test("a participant cannot delete another's message", async () => {
    const { service } = setup({ messages: [{ sender: 11 }] });
    const err = await reject(service.remove(ALI, 1));
    expect(err.statusCode).toBe(403);
    expect(err.message).toBe('You can delete only your own messages.');
  });

  test('the sender, the organizer and an admin can; the message becomes "removed"', async () => {
    const { service } = setup({ messages: [{ sender: 10 }, { sender: 11 }, { sender: 11 }] });
    expect(await service.remove(ALI, 1)).toMatchObject({ deleted: true, body: null });
    expect(await service.remove(ORG, 2)).toMatchObject({ deleted: true });
    expect(await service.remove(ADMIN, 3)).toMatchObject({ deleted: true });
    expect(await service.remove(ADMIN, 3)).toMatchObject({ deleted: true }); // twice is harmless
  });

  test('an unknown message is 404; after the event only moderators may delete', async () => {
    expect((await reject(setup().service.remove(ALI, 9))).statusCode).toBe(404);
    const { service } = setup({ status: 'completed', messages: [{ sender: 10 }, { sender: 10 }] });
    expect((await reject(service.remove(ALI, 1))).statusCode).toBe(422);
    await expect(service.remove(ORG, 2)).resolves.toMatchObject({ deleted: true });
  });
});
