// Payment models without a database (SDS 3.2): amount, state changes,
// who may review, and receipt checks.
const Payment = require('../../src/models/payments/Payment');
const RegistrationPayment = require('../../src/models/payments/RegistrationPayment');
const Receipt = require('../../src/models/payments/Receipt');
const PaymentFactory = require('../../src/models/payments/PaymentFactory');
const P = require('../../src/models/users/permissions');
const { ConflictError, ValidationError } = require('../../src/errors');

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

test('the amount is the event fee from the registration; the reference is trimmed', () => {
  expect(RegistrationPayment.calculateAmount({ event: { fee: 2500 } })).toBe(2500);
  const p = make();
  expect(p.amount).toBe(1500);
  expect(p.transactionRef).toBe('TXN-1');
  expect(p.toJSON()).toMatchObject({ type: 'registration', status: 'pending', registration: { id: 9 } });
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

test('onVerified confirms a pending registration, or marks a refund if it was cancelled', async () => {
  const confirm = jest.fn();
  const pending = make();
  pending.markVerified(7);
  expect(await pending.onVerified({ registrationRepository: { confirm } }, 'client')).toBe('confirmed');
  expect(confirm).toHaveBeenCalledWith(9, 'client');

  const gone = make({ registration: { id: 10, status: 'cancelled', organizerId: 7 } });
  gone.markVerified(7);
  expect(await gone.onVerified({ registrationRepository: { confirm } }, 'client')).toBe('refund_due');
  expect(gone.status).toBe('refund_pending');
  expect(confirm).toHaveBeenCalledTimes(1);
});

test('receipt type comes from the bytes; names are made safe', () => {
  const png = Receipt.fromUpload({ originalname: 'my slip (1).PNG', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]) });
  expect([png.mimeType, png.fileName]).toEqual(['image/png', 'my-slip-1.png']);
  const jpg = Receipt.fromUpload({ originalname: 'x.pdf', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) });
  expect([jpg.mimeType, jpg.fileName]).toEqual(['image/jpeg', 'x.jpg']);
  expect(() => Receipt.fromUpload({ originalname: 'a.pdf', buffer: Buffer.from('MZ....') })).toThrow(ValidationError);
  expect(() => Receipt.fromUpload({ originalname: 'a.pdf', buffer: Buffer.alloc(0) })).toThrow('empty');
  expect(Receipt.safeName('../../...', '.pdf')).toBe('receipt.pdf');
});

test('the factory builds a RegistrationPayment from a row', () => {
  const p = PaymentFactory.fromRow({ payment_id: 2, payer_id: 4, payment_type: 'registration', amount: '900.00', method: 'easypaisa', transaction_ref: 'R-1', status: 'pending', registration_id: 9, registration_status: 'pending_payment', team_name: 'Byte Me', organizer_id: 7 });
  expect(p).toBeInstanceOf(RegistrationPayment);
  expect(p.toJSON().registration).toMatchObject({ kind: 'team', teamName: 'Byte Me' });
  expect(() => PaymentFactory.fromRow({ payment_type: 'mystery', transaction_ref: 'x' })).toThrow('Unknown');
});
