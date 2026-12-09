// Payments and finance (SRS 3.4, UC-06, UC-07). Money is paid outside
// Eventide; a payment records the payer's claim and staff check it against
// the bank or wallet statement. A payment pays for one item: a registration
// (Module 8) a sponsorship or (Module 9) a hostel stay. Each kind of item says below how it is found,
// locked and checked; verify / reject run through the Payment parent type.
const NotificationService = require('./NotificationService');
const RegistrationPayment = require('../models/payments/RegistrationPayment');
const SponsorshipPayment = require('../models/payments/SponsorshipPayment');
const AccommodationPayment = require('../models/payments/AccommodationPayment');
const Registration = require('../models/registrations/Registration');
const P = require('../models/users/permissions');
const { NotFoundError, ForbiddenError, ConflictError, RuleViolationError, ValidationError } = require('../errors');

class PaymentService {
  #payments;
  #registrations;
  #sponsorships;
  #accommodation;
  #events;
  #services;
  #files;
  #maxReceiptBytes;
  #notify;
  #kinds;

  constructor({
    paymentRepository,
    registrationRepository,
    sponsorshipRepository = null,
    accommodationRepository = null,
    accommodationService = null,
    eventRepository = null,
    fileStore,
    maxReceiptBytes = 100 * 1024 * 1024,
    notificationService = NotificationService.NONE,
  }) {
    this.#notify = notificationService;
    this.#payments = paymentRepository;
    this.#events = eventRepository;
    this.#registrations = registrationRepository;
    this.#sponsorships = sponsorshipRepository;
    this.#accommodation = accommodationService;
    this.#files = fileStore;
    this.#maxReceiptBytes = maxReceiptBytes;
    // What Payment.onVerified / lockItem may use to reach the item it pays for.
    this.#services = { registrationRepository, sponsorshipRepository, accommodationRepository, accommodationService };
    this.#kinds = {
      registration: {
        column: 'registrationId',
        find: (user, id) => this.#payableRegistration(user, id),
        lock: (id, client) => this.#registrations.lock(id, client),
        reload: (id, client) => this.#registrations.findById(id, client),
        assertPayable: (item) => PaymentService.#assertRegistrationPayable(item),
        payments: async (id, client) => (await this.#payments.forRegistrations([id], client)).get(id) ?? [],
        amount: (item) => RegistrationPayment.calculateAmount(item),
        eventId: (item) => item.eventId,
        title: (item) => item.event?.title,
        waiting: 'A payment for this registration is already waiting for verification.',
      },
      sponsorship: {
        column: 'sponsorshipId',
        find: (user, id) => this.#payableSponsorship(user, id),
        lock: (id, client) => this.#sponsorships.lock(id, client),
        reload: (id, client) => this.#sponsorships.findById(id, client),
        assertPayable: (item) => PaymentService.#assertSponsorshipPayable(item),
        payments: async (id, client) => (await this.#payments.forSponsorships([id], client)).get(id) ?? [],
        amount: (item) => SponsorshipPayment.calculateAmount(item),
        eventId: (item) => item.eventId,
        title: (item) => `the ${item.packageName} sponsorship of ${item.eventTitle}`,
        waiting: 'A payment for this sponsorship is already waiting for verification.',
      },
      accommodation: {
        column: 'accommodationRequestId',
        find: (user, id) => this.#accommodation.payable(user, id),
        lock: (id, client) => this.#accommodation.lock(id, client),
        reload: (id, client) => this.#accommodation.reload(id, client),
        assertPayable: (item) => PaymentService.#assertStayPayable(item),
        payments: async (id, client) => (await this.#payments.forAccommodation([id], client)).get(id) ?? [],
        amount: (item) => AccommodationPayment.calculateAmount(item),
        eventId: () => null,
        title: (item) => `a ${item.roomType} room from ${item.checkIn} to ${item.checkOut}`,
        waiting: 'A payment for this stay is already waiting for verification.',
      },
    };
  }

  /**
   * UC-06 step 1: what this registration costs, worked out on the server, and
   * the payments made for it so far.
   */
  async quote(user, registrationId) {
    const registration = await this.#payableRegistration(user, registrationId);
    const payments = await this.#kinds.registration.payments(registration.id);
    return { registration, amount: RegistrationPayment.calculateAmount(registration), payments, payTo: await this.#payTo(registration.eventId) };
  }

  /** UC-15 step 4: the same for a sponsorship (its accepted price). */
  async quoteSponsorship(user, sponsorshipId) {
    const sponsorship = await this.#payableSponsorship(user, sponsorshipId);
    const payments = await this.#kinds.sponsorship.payments(sponsorship.id);
    return { sponsorship, amount: SponsorshipPayment.calculateAmount(sponsorship), payments, payTo: await this.#payTo(sponsorship.eventId) };
  }

  /** FR-ACC-02: the same for a hostel stay (nightly price × nights); paid to the hostel. */
  async quoteAccommodation(user, requestId) {
    const request = await this.#accommodation.payable(user, requestId);
    const payments = await this.#kinds.accommodation.payments(request.id);
    return { request, amount: AccommodationPayment.calculateAmount(request), payments, payTo: await this.#accommodation.payTo() };
  }

  /**
   * FR-PAY-01, FR-PAY-02, FR-PAY-07. The amount is always computed here; any
   * amount in the request is not even read. A screenshot of the transaction is
   * required: the organizer checks it against their statement.
   * @param {{ registrationId?: number, sponsorshipId?: number, method: string, transactionRef: string }} data
   * @param {import('../models/payments/Receipt') | null} receipt
   */
  async submit(user, { registrationId, sponsorshipId, accommodationRequestId, method, transactionRef }, receipt = null) {
    if (!user.can(P.PAYMENT_SUBMIT)) throw new ForbiddenError('Only participants and sponsors submit payments.');
    if (!receipt) throw new ValidationError('receipt: attach a screenshot of the transaction', { field: 'receipt' });
    const type = sponsorshipId ? 'sponsorship' : accommodationRequestId ? 'accommodation' : 'registration';
    const kind = this.#kinds[type];
    if (type === 'registration') await this.#registrations.expireHolds(); // a hold that ran out is expired before we look
    const item = await kind.find(user, sponsorshipId ?? accommodationRequestId ?? registrationId);

    const paymentId = await this.#payments.withTransaction(async (client) => {
      await kind.lock(item.id, client);
      const current = await kind.reload(item.id, client);
      kind.assertPayable(current);
      const waiting = await kind.payments(current.id, client);
      if (waiting.some((p) => p.status === 'pending')) throw new ConflictError(kind.waiting);
      if (await this.#payments.refExists(transactionRef, client)) {
        throw new ConflictError('This transaction reference has already been used.', { field: 'transactionRef' });
      }
      if ((await this.#payments.receiptBytesUsed(client)) + receipt.size > this.#maxReceiptBytes) {
        throw new RuleViolationError('Screenshot storage is full. Ask the Admin to free some space.', { field: 'receipt' });
      }
      const id = await this.#payments.create(
        { payerId: user.getId(), type, [kind.column]: current.id, amount: kind.amount(current), method, transactionRef },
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
    const note = () => ({ kind: 'payment_submitted', title: 'New payment to verify', body: `${user.getFullName()} sent a payment for ${kind.title(item)}.` });
    // The hostel is the Admin's; every other payment goes to the event's organizer.
    if (type === 'accommodation') await this.#notify.notifyAdmins?.({ ...note(), link: '/admin/payments' });
    const eventId = kind.eventId(item);
    const organizerId = eventId ? (await this.#events?.findById(eventId))?.organizerId : null;
    if (organizerId) {
      await this.#notify.notifyUsers([organizerId], { ...note(), link: '/organizer/payments' });
    }
    return this.#payments.findById(paymentId);
  }

  /** UC-07 / FR-PAY-03, FR-PAY-04: returns { payment, outcome } ('confirmed', 'activated', 'allocated', 'waitlisted' or 'refund_due'). */
  async verify(user, paymentId) {
    return this.#review(user, paymentId, async (payment, client) => {
      payment.markVerified(user.getId());
      const outcome = await payment.onVerified(this.#services, client);
      await this.#payments.saveReview(payment, client);
      return outcome;
    });
  }

  /** FR-PAY-03: the payer sees the reason; a registration keeps its hold until it runs out. */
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

  // Locks the item before the payment (the cancel triggers go in the same
  // order), so a cancel and a verify never deadlock.
  async #review(user, paymentId, change) {
    const found = await this.#payments.findById(paymentId);
    if (!found || !found.isVisibleTo(user)) throw new NotFoundError('Payment not found.');
    if (!found.canBeReviewedBy(user)) throw new ForbiddenError('Only the organizer of this event or the Admin can review this payment.');

    const outcome = await this.#payments.withTransaction(async (client) => {
      await found.lockItem(this.#services, client);
      const payment = await this.#payments.findById(paymentId, client, { lock: true });
      return change(payment, client);
    });
    const payment = await this.#payments.findById(paymentId);
    await payment.announceReview(this.#notify, outcome);
    return { payment, outcome };
  }

  // Where to send the money: the organizer's accounts from the event.
  async #payTo(eventId) {
    const event = await this.#events?.findById(eventId);
    return { organizerName: event?.toSummaryJSON().organizer.name ?? null, paymentDetails: event?.paymentDetails ?? '' };
  }

  async #payableRegistration(user, registrationId) {
    const registration = await this.#registrations.findById(registrationId);
    if (!registration || !registration.hasMember(user.getId())) throw new NotFoundError('Registration not found.');
    if (registration.ownerId() !== user.getId()) throw new ForbiddenError('Only the team leader pays for this registration.');
    return registration;
  }

  async #payableSponsorship(user, sponsorshipId) {
    const sponsorship = await this.#sponsorships?.findById(sponsorshipId);
    if (!sponsorship || sponsorship.sponsorId !== user.getId()) throw new NotFoundError('Sponsorship not found.');
    return sponsorship;
  }

  static #assertRegistrationPayable(registration) {
    const S = Registration.STATUS;
    if (registration.status === S.CONFIRMED) throw new ConflictError('This registration is already paid and confirmed.');
    if (registration.status === S.EXPIRED || (registration.holdExpiresAt && new Date(registration.holdExpiresAt) <= new Date())) {
      throw new RuleViolationError('Registration expired, register again.');
    }
    if (registration.status === S.CANCELLED) throw new RuleViolationError('This registration was cancelled.');
  }

  static #assertStayPayable(request) {
    if (request.status === 'pending_payment') return;
    if (request.status === 'cancelled') throw new RuleViolationError('This accommodation request was withdrawn.');
    throw new ConflictError('This stay is already paid.');
  }

  static #assertSponsorshipPayable(sponsorship) {
    if (sponsorship.isActive()) throw new ConflictError('This sponsorship is already paid and active.');
    if (!sponsorship.isPendingPayment()) throw new RuleViolationError('This sponsorship was cancelled.');
  }
}

module.exports = PaymentService;
