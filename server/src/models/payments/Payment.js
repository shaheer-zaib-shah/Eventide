// A payment someone says they made outside Eventide (SRS 3.4, SDS 3.2).
// Subclasses know what they pay for: how much it costs (calculateAmount) and
// what verifying it switches on (onVerified). PaymentService calls those
// through this parent type only, never by checking the subclass.
const { ConflictError } = require('../../errors');
const P = require('../users/permissions');

const STATUS = Object.freeze({
  PENDING: 'pending',
  VERIFIED: 'verified',
  REJECTED: 'rejected',
  REFUND_PENDING: 'refund_pending',
});

const METHODS = Object.freeze(['bank_transfer', 'jazzcash', 'easypaisa']);

class Payment {
  #id;
  #payer;
  #amount;
  #method;
  #transactionRef;
  #status;
  #rejectionReason;
  #reviewedBy;
  #reviewedAt;
  #createdAt;
  #receipt;

  constructor({ id = null, payer, amount, method, transactionRef, status = STATUS.PENDING, rejectionReason = null, reviewedBy = null, reviewedAt = null, createdAt = null, receipt = null }) {
    if (new.target === Payment) throw new Error('Payment is abstract; use a subclass.');
    this.#id = id;
    this.#payer = payer; // { id, name }
    this.#amount = Number(amount);
    this.#method = method;
    this.#transactionRef = transactionRef.trim();
    this.#status = status;
    this.#rejectionReason = rejectionReason;
    this.#reviewedBy = reviewedBy;
    this.#reviewedAt = reviewedAt;
    this.#createdAt = createdAt;
    this.#receipt = receipt; // { fileName, mimeType, size } or null
  }

  // ---- what each kind defines -----------------------------------------------------

  /** @returns {'registration' | 'sponsorship' | 'accommodation'} */
  type() {
    throw new Error(`${this.constructor.name} must implement type()`);
  }

  /** The id of the user responsible for checking this payment (the event's organizer, ...). */
  reviewerId() {
    throw new Error(`${this.constructor.name} must implement reviewerId()`);
  }

  /** Switch on what the payment pays for, inside the verify transaction (FR-PAY-04). */
  // eslint-disable-next-line no-unused-vars -- documented signature for subclasses
  async onVerified(services, client) {
    throw new Error(`${this.constructor.name} must implement onVerified()`);
  }

  /** Lock the item this pays for, before the payment row (verify / reject keep this order). */
  // eslint-disable-next-line no-unused-vars -- documented signature for subclasses
  async lockItem(services, client) {
    throw new Error(`${this.constructor.name} must implement lockItem()`);
  }

  /** Tell the payer (and their team) what the review decided (FR-LIVE-03). */
  // eslint-disable-next-line no-unused-vars -- documented signature for subclasses
  async announceReview(notify, outcome) {
    throw new Error(`${this.constructor.name} must implement announceReview()`);
  }

  /** Item fields for the API ({ registration: {...} }, ...). */
  itemJSON() {
    throw new Error(`${this.constructor.name} must implement itemJSON()`);
  }

  // ---- shared state changes (FR-PAY-03) ------------------------------------------------

  markVerified(reviewerId) {
    this.#assertPending();
    this.#status = STATUS.VERIFIED;
    this.#reviewed(reviewerId);
  }

  markRejected(reviewerId, reason) {
    this.#assertPending();
    this.#status = STATUS.REJECTED;
    this.#rejectionReason = reason.trim();
    this.#reviewed(reviewerId);
  }

  // The money arrived for something that no longer stands (cancelled): it is owed back.
  markRefundDue() {
    this.#status = STATUS.REFUND_PENDING;
  }

  // The payer, the reviewer of the item, or whoever may see every payment.
  isVisibleTo(user) {
    return user.getId() === this.#payer.id || this.canBeReviewedBy(user);
  }

  canBeReviewedBy(user) {
    return user.can(P.PAYMENT_VIEW_ALL) || (user.can(P.PAYMENT_VERIFY) && user.getId() === this.reviewerId());
  }

  // ---- getters --------------------------------------------------------------------------

  get id() {
    return this.#id;
  }

  get payerId() {
    return this.#payer.id;
  }

  get amount() {
    return this.#amount;
  }

  get method() {
    return this.#method;
  }

  get transactionRef() {
    return this.#transactionRef;
  }

  get status() {
    return this.#status;
  }

  get rejectionReason() {
    return this.#rejectionReason;
  }

  get reviewedBy() {
    return this.#reviewedBy;
  }

  get hasReceipt() {
    return this.#receipt !== null;
  }

  toJSON() {
    return {
      id: this.#id,
      type: this.type(),
      payer: { ...this.#payer },
      amount: this.#amount,
      method: this.#method,
      transactionRef: this.#transactionRef,
      status: this.#status,
      rejectionReason: this.#rejectionReason,
      reviewedAt: this.#reviewedAt,
      createdAt: this.#createdAt,
      receipt: this.#receipt ? { ...this.#receipt } : null,
      ...this.itemJSON(),
    };
  }

  #assertPending() {
    if (this.#status !== STATUS.PENDING) {
      throw new ConflictError(`This payment is already ${this.#status.replace('_', ' ')}.`);
    }
  }

  #reviewed(reviewerId) {
    this.#reviewedBy = reviewerId;
    this.#reviewedAt = new Date();
  }
}

Payment.STATUS = STATUS;
Payment.METHODS = METHODS;

module.exports = Payment;
