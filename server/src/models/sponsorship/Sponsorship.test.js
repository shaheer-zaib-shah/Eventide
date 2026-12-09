const Sponsorship = require('./Sponsorship');
const P = require('../users/permissions');

const make = (over = {}) =>
  new Sponsorship({
    id: 7,
    sponsor: { id: 40, name: 'Ayesha Khan', companyName: 'Nexa Tech' },
    event: { id: 3, title: 'Hackathon Sprint', organizerId: 10 },
    pkg: { id: 2, name: 'Gold', benefits: ['Logo', 'Stall'] },
    price: '250000.00',
    status: 'active',
    termsAcceptedAt: new Date(),
    deliverables: [
      { id: 1, description: 'Logo', status: 'delivered' },
      { id: 2, description: 'Stall', status: 'in_progress' },
    ],
    ...over,
  });

const user = (id, perms) => ({ getId: () => id, can: (p) => perms.includes(p) });
const organizer = (id) => user(id, [P.SPONSORSHIP_MANAGE, P.PAYMENT_VERIFY]);
const admin = user(1, Object.values(P));

test('progress counts delivered deliverables', () => {
  expect(make().progress()).toEqual({ delivered: 1, total: 2 });
  expect(make().toJSON()).toMatchObject({ price: 250000, package: { name: 'Gold' }, progress: { delivered: 1, total: 2 } });
});

test("the event's organizer and the Admin manage it; another organizer does not", () => {
  expect(make().canBeManagedBy(organizer(10))).toBe(true);
  expect(make().canBeManagedBy(admin)).toBe(true);
  expect(make().canBeManagedBy(organizer(11))).toBe(false);
});

test('the sponsor sees their own; other sponsors do not', () => {
  expect(make().isVisibleTo(user(40, [P.SPONSORSHIP_BUY]))).toBe(true);
  expect(make().isVisibleTo(user(41, [P.SPONSORSHIP_BUY]))).toBe(false);
});

test('status helpers', () => {
  expect(make({ status: 'pending_payment' }).isPendingPayment()).toBe(true);
  expect(make({ status: 'cancelled' }).isActive()).toBe(false);
});
