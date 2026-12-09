const NotificationService = require('./NotificationService');

const user = (id) => ({ getId: () => id });

function setup({ failAdd = false } = {}) {
  const rows = [];
  const published = [];
  const repo = {
    addMany: async (ids, note) => {
      if (failAdd) throw new Error('db down');
      ids.forEach((id) => rows.push({ id: rows.length + 1, userId: id, ...note, read: false }));
      return ids;
    },
    latestFor: async (userId) => rows.filter((r) => r.userId === userId).reverse(),
    unreadCount: async (userId) => rows.filter((r) => r.userId === userId && !r.read).length,
    markRead: async (userId, id) => {
      const row = rows.find((r) => r.id === id && r.userId === userId);
      if (row) row.read = true;
      return !!row;
    },
    markAllRead: async (userId) => rows.filter((r) => r.userId === userId).forEach((r) => (r.read = true)),
    registrationMembers: async () => [4, 5],
    confirmedParticipants: async () => [4, 5, 6],
  };
  const log = { error: jest.fn() };
  const service = new NotificationService({ notificationRepository: repo, liveHub: { publish: (...args) => published.push(args) }, log });
  return { service, published, log };
}

const NOTE = { kind: 'payment_verified', title: 'Payment verified', body: 'Your registration is confirmed.', link: '/participant/registrations' };

describe('NotificationService (FR-LIVE-03)', () => {
  test('notifying stores one row per person and pushes on user:{id}', async () => {
    const { service, published } = setup();
    expect(await service.notifyRegistration(9, NOTE)).toBe(2);
    expect(published).toEqual([['user:4', 'notification', { kind: 'payment_verified' }], ['user:5', 'notification', { kind: 'payment_verified' }]]);
    expect(await service.list(user(4))).toMatchObject({ unread: 1, notifications: [{ title: 'Payment verified' }] });
  });

  test('the same person is told once; event participants all get it', async () => {
    const { service } = setup();
    expect(await service.notifyUsers([4, 4, 5], NOTE)).toBe(2);
    expect(await service.notifyEventParticipants(3, { ...NOTE, kind: 'schedule_changed' })).toBe(3);
  });

  test('mark one read, then all read', async () => {
    const { service } = setup();
    await service.notifyUsers([4], NOTE);
    await service.notifyUsers([4], { ...NOTE, title: 'Second' });
    const { notifications } = await service.list(user(4));
    expect((await service.markRead(user(4), notifications[0].id)).unread).toBe(1);
    expect((await service.markAllRead(user(4))).unread).toBe(0);
  });

  test("another user's notification is 404", async () => {
    const { service } = setup();
    await service.notifyUsers([4], NOTE);
    await expect(service.markRead(user(5), 1)).rejects.toMatchObject({ statusCode: 404 });
  });

  test('a failure to save is logged and never thrown', async () => {
    const { service, log } = setup({ failAdd: true });
    await expect(service.notifyUsers([4], NOTE)).resolves.toBe(0);
    expect(log.error).toHaveBeenCalled();
  });
});
