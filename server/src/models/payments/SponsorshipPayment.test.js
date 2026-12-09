const SponsorshipPayment = require('./SponsorshipPayment');
const PaymentFactory = require('./PaymentFactory');

const row = (over = {}) => ({
  payment_id: 5,
  payer_id: 40,
  payer_name: 'Ayesha Khan',
  payer_email: 'a@x.pk',
  payment_type: 'sponsorship',
  amount: '250000.00',
  method: 'bank_transfer',
  transaction_ref: 'IBFT-9911',
  status: 'pending',
  sponsorship_id: 7,
  sponsorship_status: 'pending_payment',
  package_name: 'Gold',
  event_id: 3,
  event_title: 'Hackathon Sprint',
  organizer_id: 10,
  ...over,
});

test('the factory builds a SponsorshipPayment reviewed by the event organizer', () => {
  const p = PaymentFactory.fromRow(row());
  expect(p).toBeInstanceOf(SponsorshipPayment);
  expect(p.type()).toBe('sponsorship');
  expect(p.reviewerId()).toBe(10);
  expect(p.toJSON().sponsorship).toEqual({ id: 7, status: 'pending_payment', packageName: 'Gold', eventId: 3, eventTitle: 'Hackathon Sprint', organizerId: 10 });
});

test('the amount is the price the sponsor accepted', () => {
  expect(SponsorshipPayment.calculateAmount({ price: 250000 })).toBe(250000);
});

test('verifying activates a pending sponsorship (FR-SPN-03)', async () => {
  const p = PaymentFactory.fromRow(row());
  const activate = jest.fn();
  p.markVerified(10);
  expect(await p.onVerified({ sponsorshipRepository: { activate } }, 'c')).toBe('activated');
  expect(activate).toHaveBeenCalledWith(7, 'c');
});

test('a sponsorship cancelled meanwhile: the money is owed back', async () => {
  const p = PaymentFactory.fromRow(row({ sponsorship_status: 'cancelled' }));
  const activate = jest.fn();
  p.markVerified(10);
  expect(await p.onVerified({ sponsorshipRepository: { activate } }, 'c')).toBe('refund_due');
  expect(activate).not.toHaveBeenCalled();
  expect(p.status).toBe('refund_pending');
});

test('the sponsor is told the outcome', async () => {
  const p = PaymentFactory.fromRow(row());
  const notify = { notifyUsers: jest.fn() };
  await p.announceReview(notify, 'activated');
  expect(notify.notifyUsers).toHaveBeenCalledWith([40], expect.objectContaining({ kind: 'sponsorship_activated', link: '/sponsor/deliverables' }));
});
