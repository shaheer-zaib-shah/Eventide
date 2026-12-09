const AccommodationPayment = require('./AccommodationPayment');
const P = require('../users/permissions');

const make = (status = 'pending_payment') =>
  new AccommodationPayment({
    id: 9,
    payer: { id: 5, name: 'Ayesha Raza' },
    amount: 3600,
    method: 'jazzcash',
    transactionRef: 'JC-1',
    request: { id: 3, status, roomType: 'double', checkIn: '2026-12-19', checkOut: '2026-12-22', nights: 3, roomName: null },
  });

describe('AccommodationPayment', () => {
  test('the amount is the stay\'s nightly price × nights', () => {
    expect(AccommodationPayment.calculateAmount({ amount: 3600 })).toBe(3600);
    expect(make().type()).toBe('accommodation');
  });

  test('only the Admin reviews it, never an event organizer', () => {
    const organizer = { getId: () => 10, can: (p) => p === P.PAYMENT_VERIFY };
    const admin = { getId: () => 1, can: () => true };
    expect(make().canBeReviewedBy(organizer)).toBe(false);
    expect(make().canBeReviewedBy(admin)).toBe(true);
  });

  test('verifying places the guest; a withdrawn stay is owed back', async () => {
    const accommodationService = { placePaid: jest.fn(async () => ({ status: 'allocated', roomName: 'B-201' })) };
    const payment = make();
    expect(await payment.onVerified({ accommodationService }, 'client')).toBe('allocated');
    expect(payment.toJSON().accommodation).toMatchObject({ status: 'allocated', roomName: 'B-201' });

    const withdrawn = make('cancelled');
    expect(await withdrawn.onVerified({ accommodationService }, 'client')).toBe('refund_due');
    expect(withdrawn.status).toBe('refund_pending');
  });

  test('a wait-listed guest is told, and so are the Admins', async () => {
    const notify = { notifyUsers: jest.fn(async () => 1), notifyAdmins: jest.fn(async () => 1) };
    await make().announceReview(notify, 'waitlisted');
    expect(notify.notifyUsers).toHaveBeenCalledWith([5], expect.objectContaining({ title: 'Payment verified, wait-listed' }));
    expect(notify.notifyAdmins).toHaveBeenCalledWith(expect.objectContaining({ kind: 'room_waitlisted' }));
  });
});
