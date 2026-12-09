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

  reviewerId() {
    return this.#registration.organizerId;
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
