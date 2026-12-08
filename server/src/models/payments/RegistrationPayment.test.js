// Payment model tests (Module 4), beside the file they test.

const RegistrationPayment = require('./RegistrationPayment');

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

test('the amount is the event fee from the registration; the reference is trimmed', () => {
  expect(RegistrationPayment.calculateAmount({ event: { fee: 2500 } })).toBe(2500);
  const p = make();
  expect(p.amount).toBe(1500);
  expect(p.transactionRef).toBe('TXN-1');
  expect(p.toJSON()).toMatchObject({ type: 'registration', status: 'pending', registration: { id: 9 } });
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

