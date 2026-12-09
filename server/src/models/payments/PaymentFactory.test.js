// Payment model tests (Module 4), beside the file they test.

const RegistrationPayment = require('./RegistrationPayment');
const PaymentFactory = require('./PaymentFactory');

test('the factory builds a RegistrationPayment from a row', () => {
  const p = PaymentFactory.fromRow({ payment_id: 2, payer_id: 4, payment_type: 'registration', amount: '900.00', method: 'easypaisa', transaction_ref: 'R-1', status: 'pending', registration_id: 9, registration_status: 'pending_payment', team_name: 'Byte Me', organizer_id: 7 });
  expect(p).toBeInstanceOf(RegistrationPayment);
  expect(p.toJSON().registration).toMatchObject({ kind: 'team', teamName: 'Byte Me' });
  expect(() => PaymentFactory.fromRow({ payment_type: 'mystery', transaction_ref: 'x' })).toThrow('Unknown');
});

