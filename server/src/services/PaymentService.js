// Payments and finance (SRS 3.4, UC-06, UC-07). Money is paid outside
// Eventide; a payment records the payer's claim and staff check it against
// the bank or wallet statement. Verify / reject run through the Payment
// parent type, so sponsorship and accommodation payments plug in later.
const NotificationService = require('./NotificationService');
const RegistrationPayment = require('../models/payments/RegistrationPayment');
const Registration = require('../models/registrations/Registration');
const P = require('../models/users/permissions');
const { NotFoundError, ForbiddenError, ConflictError, RuleViolationError, ValidationError } = require('../errors');

class PaymentService {
  #payments;
  #registrations;
  #services;
  #files;
  #maxReceiptBytes;

  #events;

  #notify;

  constructor({ paymentRepository, registrationRepository, eventRepository = null, fileStore, maxReceiptBytes = 100 * 1024 * 1024, notificationService = NotificationService.NONE }) {
    this.#notify = notificationService;
    this.#payments = paymentRepository;
    this.#events = eventRepository;
    this.#registrations = registrationRepository;
    this.#files = fileStore;
    this.#maxReceiptBytes = maxReceiptBytes;
    // What Payment.onVerified may use to switch on the item it pays for.
    this.#services = { registrationRepository };
  }

  /**
   * UC-06 step 1: what this registration costs, worked out on the server, and
   * the payments made for it so far.
   */
  async quote(user, registrationId) {
    const registration = await this.#payableRegistration(user, registrationId);
    const payments = (await this.#payments.forRegistrations([registration.id])).get(registration.id) ?? [];
    // Where to send the money: the organizer's accounts from the event.
    const event = await this.#events?.findById(registration.eventId);
    const payTo = { organizerName: event?.toSummaryJSON().organizer.name ?? null, paymentDetails: event?.paymentDetails ?? '' };
    return { registration, amount: RegistrationPayment.calculateAmount(registration), payments, payTo };
  }

  /**
   * FR-PAY-01, FR-PAY-02, FR-PAY-07. The amount is always computed here; any
   * amount in the request is not even read. A screenshot of the transaction is
   * required: the organizer checks it against their statement.
   * @param {{ registrationId: number, method: string, transactionRef: string }} data
   * @param {import('../models/payments/Receipt') | null} receipt
   */
  async submit(user, { registrationId, method, transactionRef }, receipt = null) {
    if (!user.can(P.PAYMENT_SUBMIT)) throw new ForbiddenError('Only participants and sponsors submit payments.');
    if (!receipt) throw new ValidationError('receipt: attach a screenshot of the transaction', { field: 'receipt' });
    await this.#registrations.expireHolds(); // a hold that ran out is expired before we look
    const registration = await this.#payableRegistration(user, registrationId);

    const paymentId = await this.#payments.withTransaction(async (client) => {
      await this.#registrations.lock(registration.id, client);
      const current = await this.#registrations.findById(registration.id, client);
      this.#assertPayable(current);
      const waiting = (await this.#payments.forRegistrations([current.id], client)).get(current.id) ?? [];
      if (waiting.some((p) => p.status === 'pending')) {
        throw new ConflictError('A payment for this registration is already waiting for verification.');
      }
      if (await this.#payments.refExists(transactionRef, client)) {
        throw new ConflictError('This transaction reference has already been used.', { field: 'transactionRef' });
      }
      if ((await this.#payments.receiptBytesUsed(client)) + receipt.size > this.#maxReceiptBytes) {
        throw new RuleViolationError('Screenshot storage is full. Ask the Admin to free some space.', { field: 'receipt' });
      }
      const id = await this.#payments.create(
        {
          payerId: user.getId(),
          type: 'registration',
          registrationId: current.id,
          amount: RegistrationPayment.calculateAmount(current),
          method,
          transactionRef,
        },
        receipt,
        client
      );
      // Stored before COMMIT: if storage fails, no payment row is left without its file.
      await this.#files.put(receipt.storageKey, receipt.data, receipt.mimeType);
      return id;
    }).catch(async (err) => {
      // The file may be stored while COMMIT failed: remove it so nothing is orphaned.
      await this.#files.remove(receipt.storageKey).catch(() => {});
      throw err;
    });
    const organizerId = (await this.#events?.findById(registration.eventId))?.organizerId;
    if (organizerId) {
      await this.#notify.notifyUsers([organizerId], {
        kind: 'payment_submitted',
        title: 'New payment to verify',
        body: `${user.getFullName()} sent a payment for ${registration.event.title}.`,
        link: '/organizer/payments',
      });
    }
    return this.#payments.findById(paymentId);
  }

  /** UC-07 / FR-PAY-03, FR-PAY-04: returns { payment, outcome } ('confirmed' or 'refund_due'). */
  async verify(user, paymentId) {
    return this.#review(user, paymentId, async (payment, client) => {
      payment.markVerified(user.getId());
      const outcome = await payment.onVerified(this.#services, client);
      await this.#payments.saveReview(payment, client);
      return outcome;
    });
  }

  /** FR-PAY-03: the payer sees the reason; the registration keeps its hold until it runs out. */
  async reject(user, paymentId, reason) {
    return this.#review(user, paymentId, async (payment, client) => {
      payment.markRejected(user.getId(), reason);
      await this.#payments.saveReview(payment, client);
      return 'rejected';
    });
  }

  // FR-PAY-06: own history.
  async listMine(user, filters = {}) {
    return this.#payments.list({ ...filters, payerId: user.getId() });
  }

  // FR-PAY-06: the Admin sees every payment; an organizer those of their own events.
  async listForReview(user, filters = {}) {
    if (user.can(P.PAYMENT_VIEW_ALL)) return this.#payments.list(filters);
    if (user.can(P.PAYMENT_VERIFY)) return this.#payments.list({ ...filters, organizerId: user.getId() });
    throw new ForbiddenError('You cannot review payments.');
  }

  async findOne(user, paymentId) {
    const payment = await this.#payments.findById(paymentId);
    if (!payment || !payment.isVisibleTo(user)) throw new NotFoundError('Payment not found.');
    return payment;
  }

  async receipt(user, paymentId) {
    const payment = await this.findOne(user, paymentId);
    const receipt = payment.hasReceipt ? await this.#payments.receiptOf(payment.id) : null;
    const data = receipt ? await this.#files.get(receipt.storageKey) : null;
    if (!data) throw new NotFoundError('This payment has no screenshot.');
    return { fileName: receipt.fileName, mimeType: receipt.mimeType, data };
  }

  // ---- helpers ----------------------------------------------------------------------

  // Locks the registration before the payment (the cancel trigger goes in the
  // same order), so a cancel and a verify never deadlock.
  async #review(user, paymentId, change) {
    const found = await this.#payments.findById(paymentId);
    if (!found || !found.isVisibleTo(user)) throw new NotFoundError('Payment not found.');
    if (!found.canBeReviewedBy(user)) throw new ForbiddenError('Only the organizer of this event or the Admin can review this payment.');

    const outcome = await this.#payments.withTransaction(async (client) => {
      await this.#registrations.lock(found.registrationId, client);
      const payment = await this.#payments.findById(paymentId, client, { lock: true });
      return change(payment, client);
    });
    const payment = await this.#payments.findById(paymentId);
    await this.#notify.notifyRegistration(found.registrationId, PaymentService.#reviewNote(outcome, payment));
    return { payment, outcome };
  }

  // FR-LIVE-03: what the payer (and their team) is told after a review.
  static #reviewNote(outcome, payment) {
    const title = payment.toJSON().registration?.eventTitle ?? 'your event';
    if (outcome === 'rejected') {
      return { kind: 'payment_rejected', title: 'Payment rejected', body: `Your payment for ${title} was rejected: ${payment.rejectionReason ?? 'see Payments for the reason'}.`, link: '/payments' };
    }
    if (outcome === 'refund_due') {
      return { kind: 'payment_verified', title: 'Payment verified, refund due', body: `The registration for ${title} was cancelled, so this payment will be refunded.`, link: '/payments' };
    }
    return { kind: 'payment_verified', title: 'Payment verified', body: `Your registration for ${title} is confirmed. The event chat is open.`, link: '/participant/registrations' };
  }

  async #payableRegistration(user, registrationId) {
    const registration = await this.#registrations.findById(registrationId);
    if (!registration || !registration.hasMember(user.getId())) throw new NotFoundError('Registration not found.');
    if (registration.ownerId() !== user.getId()) throw new ForbiddenError('Only the team leader pays for this registration.');
    return registration;
  }

  #assertPayable(registration) {
    const S = Registration.STATUS;
    if (registration.status === S.CONFIRMED) throw new ConflictError('This registration is already paid and confirmed.');
    if (registration.status === S.EXPIRED || (registration.holdExpiresAt && new Date(registration.holdExpiresAt) <= new Date())) {
      throw new RuleViolationError('Registration expired, register again.');
    }
    if (registration.status === S.CANCELLED) throw new RuleViolationError('This registration was cancelled.');
  }
}

module.exports = PaymentService;
