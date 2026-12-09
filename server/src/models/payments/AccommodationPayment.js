// Pays for a hostel stay (FR-ACC-02): nightly price × nights. The Admin runs
// the hostel, so only the Admin reviews it. Verifying it gives the guest a
// room, or puts the request on the waiting list (FR-ACC-03).
const Payment = require('./Payment');

class AccommodationPayment extends Payment {
  #request;

  // request: { id, status, roomType, checkIn, checkOut, nights, roomName }
  constructor({ request, ...rest }) {
    super(rest);
    this.#request = request;
  }

  // FR-PAY-01 / FR-ACC-02: the server's figure.
  static calculateAmount(request) {
    return request.amount;
  }

  type() {
    return 'accommodation';
  }

  get requestId() {
    return this.#request.id;
  }

  // No event organizer reviews a hostel payment: only the Admin (PAYMENT_VIEW_ALL).
  reviewerId() {
    return null;
  }

  async lockItem({ accommodationRepository }, client) {
    await accommodationRepository.lockRequest(this.#request.id, client);
  }

  // Withdrawn while the payment waited: the money is owed back.
  async onVerified({ accommodationService }, client) {
    if (this.#request.status === 'pending_payment') {
      const placed = await accommodationService.placePaid(this.#request.id, client);
      this.#request = { ...this.#request, status: placed.status, roomName: placed.roomName };
      return placed.status; // 'allocated' or 'waitlisted'
    }
    this.markRefundDue();
    return 'refund_due';
  }

  // FR-LIVE-03: the guest hears the outcome; the Admins hear about a wait-listed request.
  async announceReview(notify, outcome) {
    const stay = `your stay (${this.#request.checkIn} to ${this.#request.checkOut})`;
    const notes = {
      allocated: { kind: 'room_allocated', title: 'Room given', body: `Your payment was verified. Room ${this.#request.roomName} is yours for ${stay}.`, link: '/participant/accommodation' },
      waitlisted: { kind: 'payment_verified', title: 'Payment verified, wait-listed', body: `No ${this.#request.roomType} room is free on every night of ${stay}. You are on the waiting list.`, link: '/participant/accommodation' },
      refund_due: { kind: 'payment_verified', title: 'Payment verified, refund due', body: 'Your stay was withdrawn, so this payment will be refunded.', link: '/payments' },
      rejected: { kind: 'payment_rejected', title: 'Payment rejected', body: `Your payment for ${stay} was rejected: ${this.rejectionReason ?? 'see Payments for the reason'}.`, link: '/payments' },
    };
    const sent = await notify.notifyUsers([this.payerId], notes[outcome]);
    if (outcome === 'waitlisted') {
      await notify.notifyAdmins({ kind: 'room_waitlisted', title: 'Request wait-listed', body: `${this.toJSON().payer.name} paid for a ${this.#request.roomType} room but none is free on every night.`, link: '/admin/hostel' });
    }
    return sent;
  }

  itemJSON() {
    return { accommodation: { ...this.#request } };
  }
}

module.exports = AccommodationPayment;
