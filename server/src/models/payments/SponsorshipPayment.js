// Pays for a sponsorship (FR-SPN-03, UC-15 step 4): the price the sponsor
// accepted. Verifying it makes the sponsorship ACTIVE and lists its deliverables.
const Payment = require('./Payment');

class SponsorshipPayment extends Payment {
  #sponsorship;

  // sponsorship: { id, status, packageName, eventId, eventTitle, organizerId }
  constructor({ sponsorship, ...rest }) {
    super(rest);
    this.#sponsorship = sponsorship;
  }

  // FR-PAY-01: the server's figure, fixed when the contract was accepted.
  static calculateAmount(sponsorship) {
    return sponsorship.price;
  }

  type() {
    return 'sponsorship';
  }

  get sponsorshipId() {
    return this.#sponsorship.id;
  }

  get eventId() {
    return this.#sponsorship.eventId;
  }

  reviewerId() {
    return this.#sponsorship.organizerId;
  }

  async lockItem({ sponsorshipRepository }, client) {
    await sponsorshipRepository.lock(this.#sponsorship.id, client);
  }

  // Cancelled while the payment waited (e.g. the event was cancelled): owed back.
  async onVerified({ sponsorshipRepository }, client) {
    if (this.#sponsorship.status === 'pending_payment') {
      await sponsorshipRepository.activate(this.#sponsorship.id, client);
      this.#sponsorship = { ...this.#sponsorship, status: 'active' };
      return 'activated';
    }
    this.markRefundDue();
    return 'refund_due';
  }

  // FR-LIVE-03: the sponsor hears what the organizer decided.
  async announceReview(notify, outcome) {
    const what = `${this.#sponsorship.packageName} sponsorship of ${this.#sponsorship.eventTitle}`;
    const notes = {
      activated: { kind: 'sponsorship_activated', title: 'Sponsorship active', body: `Your payment was verified. Your ${what} is active; track its deliverables.`, link: '/sponsor/deliverables' },
      refund_due: { kind: 'payment_verified', title: 'Payment verified, refund due', body: `The ${what} was cancelled, so this payment will be refunded.`, link: '/payments' },
      rejected: { kind: 'payment_rejected', title: 'Payment rejected', body: `Your payment for the ${what} was rejected: ${this.rejectionReason ?? 'see Payments for the reason'}.`, link: '/payments' },
    };
    return notify.notifyUsers([this.payerId], notes[outcome]);
  }

  itemJSON() {
    return { sponsorship: { ...this.#sponsorship } };
  }
}

module.exports = SponsorshipPayment;
