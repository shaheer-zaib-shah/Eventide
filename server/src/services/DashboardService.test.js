// DashboardService builds exactly the widgets the user's role lists, for that user only.
const DashboardService = require('./DashboardService');
const { Admin, Participant, Judge } = require('../models/users/roles');

const user = (Role, id) => new Role({ id, fullName: 'Test User', email: `u${id}@example.com`, role: Role.ROLE, isActive: true });

function service() {
  const calls = [];
  const spy = (name, value) => (...args) => (calls.push([name, ...args]), Promise.resolve(value));
  const dashboardRepository = {
    participantSummary: spy('participantSummary', { confirmed: 2, pendingPayment: 1, nextHoldEndsAt: null, stay: null }),
    upcomingRounds: spy('upcomingRounds', []),
    myResults: spy('myResults', []),
    judgeRounds: spy('judgeRounds', [{ entries: 4, scored: 1 }]),
    adminSummary: spy('adminSummary', { accounts: 3 }),
    liveEvents: spy('liveEvents', []),
  };
  const notificationRepository = { unreadCount: spy('unreadCount', 2), latestFor: spy('latestFor', [{ id: 1 }]) };
  const chatRepository = { chatsFor: spy('chatsFor', [{ unread: 3 }, { unread: 0 }, { unread: 4 }]) };
  return { s: new DashboardService({ dashboardRepository, notificationRepository, chatRepository }), calls };
}

test('a participant gets their four widgets, built from their own id, with unread chat summed', async () => {
  const { s, calls } = service();
  const d = await s.dashboard(user(Participant, 7));
  expect(d.role).toBe('participant');
  expect(Object.keys(d.widgets)).toEqual(['participantSummary', 'upcomingRounds', 'myResults', 'notifications']);
  expect(d.widgets.participantSummary).toMatchObject({ confirmed: 2, unreadChat: { messages: 7, chats: 2 } });
  expect(d.widgets.notifications).toEqual({ unread: 2, latest: [{ id: 1 }] });
  expect(calls.filter(([name]) => name !== 'adminSummary').every(([, id]) => id === 7)).toBe(true);
  expect(calls.find(([name]) => name === 'latestFor')).toEqual(['latestFor', 7, 5]);
});

test('a judge never triggers another role\'s queries', async () => {
  const { s, calls } = service();
  const d = await s.dashboard(user(Judge, 9));
  expect(Object.keys(d.widgets)).toEqual(['judgeRounds', 'notifications']);
  expect(calls.map(([name]) => name).sort()).toEqual(['judgeRounds', 'latestFor', 'unreadCount']);
});

test('the Admin gets the Eventide-wide summary', async () => {
  const { s } = service();
  const d = await s.dashboard(user(Admin, 1));
  expect(d.widgets.adminSummary).toEqual({ accounts: 3 });
});

test('a widget nobody builds is a programming error, not an empty dashboard', async () => {
  const { s } = service();
  const odd = user(Admin, 1);
  odd.getDashboard = () => ({ title: 'x', menu: [], widgets: ['salaries'] });
  await expect(s.dashboard(odd)).rejects.toThrow('No dashboard widget called "salaries"');
});
