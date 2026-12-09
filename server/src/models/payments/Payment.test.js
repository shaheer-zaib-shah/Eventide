// Payment model tests (Module 4), beside the file they test.

const Payment = require('./Payment');
const RegistrationPayment = require('./RegistrationPayment');
const P = require('../users/permissions');

const { ConflictError } = require('../../errors');

const user = (id, perms = []) => ({ getId: () => id, can: (p) => perms.includes(p) });

const make = (overrides = {}) =>
  new RegistrationPayment({
    id: 1,
    payer: { id: 4, name: 'Ali' },
    amount: '1500.00',
    method: 'jazzcash',
    transactionRef: ' TXN-1 ',
    registration: { id: 9, status: 'pending_payment', kind: 'individual', teamName: null, eventId: 3, eventTitle: 'Pitch', organizerId: 7 },
    ...overrides,
  });

test('Payment is abstract', () => {
  expect(() => new Payment({ payer: { id: 1 }, amount: 1, method: 'jazzcash', transactionRef: 'x' })).toThrow('abstract');
});

test('verify or reject only while pending; a rejection keeps its reason', () => {
  const p = make();
  p.markRejected(7, '  Wrong reference  ');
  expect(p.status).toBe('rejected');
  expect(p.rejectionReason).toBe('Wrong reference');
  expect(() => p.markVerified(7)).toThrow(ConflictError);
});

test('who may review: the event organizer and the Admin; who may see: also the payer', () => {
  const p = make();
  expect(p.canBeReviewedBy(user(7, [P.PAYMENT_VERIFY]))).toBe(true);
  expect(p.canBeReviewedBy(user(8, [P.PAYMENT_VERIFY]))).toBe(false);
  expect(p.canBeReviewedBy(user(1, [P.PAYMENT_VIEW_ALL]))).toBe(true);
  expect(p.isVisibleTo(user(4))).toBe(true);
  expect(p.isVisibleTo(user(5))).toBe(false);
});

