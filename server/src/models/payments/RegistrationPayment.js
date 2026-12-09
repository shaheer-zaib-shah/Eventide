// Pays for a registration (FR-PAY-01, FR-PAY-04): the event fee, per
// participant or per team. Verifying it confirms the registration (BR-10).
const Payment = require('./Payment');

class RegistrationPayment extends Payment {
  #registration;

  // registration: { id, status, kind, teamName, eventId, eventTitle, organizerId }
  constructor({ registration, ...rest }) {
    super(rest);
    this.#registration = registration;
  }

  // FR-PAY-01: the server's figure; whatever the client sends is ignored.
  static calculateAmount(registration) {
    return registration.event.fee;
  }

  type() {
    return 'registration';
  }

  get registrationId() {
    return this.#registration.id;
  }

  get eventId() {
    return this.#registration.eventId;
  }

  reviewerId() {
    return this.#registration.organizerId;
  }

  async lockItem({ registrationRepository }, client) {
    await registrationRepository.lock(this.#registration.id, client);
  }

  // FR-LIVE-03: what the payer and their team are told after a review.
  async announceReview(notify, outcome) {
    const title = this.#registration.eventTitle ?? 'your event';
    const notes = {
      rejected: { kind: 'payment_rejected', title: 'Payment rejected', body: `Your payment for ${title} was rejected: ${this.rejectionReason ?? 'see Payments for the reason'}.`, link: '/payments' },
      refund_due: { kind: 'payment_verified', title: 'Payment verified, refund due', body: `The registration for ${title} was cancelled, so this payment will be refunded.`, link: '/payments' },
      confirmed: { kind: 'payment_verified', title: 'Payment verified', body: `Your registration for ${title} is confirmed. The event chat is open.`, link: '/participant/registrations' },
    };
    return notify.notifyRegistration(this.#registration.id, notes[outcome]);
  }

  // The registration was cancelled or expired while the payment waited: the
  // money is owed back instead of confirming anything.
  async onVerified({ registrationRepository }, client) {
    if (this.#registration.status === 'pending_payment') {
      await registrationRepository.confirm(this.#registration.id, client);
      this.#registration = { ...this.#registration, status: 'confirmed' };
      return 'confirmed';
    }
    this.markRefundDue();
    return 'refund_due';
  }

  itemJSON() {
    return { registration: { ...this.#registration } };
  }
}

module.exports = RegistrationPayment;
