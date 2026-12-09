// Sponsorship (SRS 3.8, UC-15, UC-16). A sponsor picks one event and one of
// the Admin's packages, accepts the contract and pays like any other payment
// (PaymentService); when the payment is verified the sponsorship is ACTIVE and
// the event's organizer delivers its benefits one by one.
const NotificationService = require('./NotificationService');
const Sponsorship = require('../models/sponsorship/Sponsorship');
const P = require('../models/users/permissions');
const { NO_LIVE } = require('../live/LiveUpdateHub');
const { NotFoundError, ForbiddenError, ConflictError, RuleViolationError, ValidationError } = require('../errors');

const OPEN_EVENT = new Set(['published', 'ongoing']);

class SponsorshipService {
  #sponsorships;
  #events;
  #notify;
  #live;

  constructor({ sponsorshipRepository, eventRepository, notificationService = NotificationService.NONE, liveHub = NO_LIVE }) {
    this.#sponsorships = sponsorshipRepository;
    this.#events = eventRepository;
    this.#notify = notificationService;
    this.#live = liveHub;
  }

  /** FR-SPN-01 / UC-15 step 1: the packages, with slots left when an event is named. */
  async packages(eventId = null) {
    if (eventId !== null) await this.#openEvent(eventId);
    return this.#sponsorships.packages(eventId);
  }

  /** FR-SPN-01: the Admin edits a package's price, slots and benefits. */
  async updatePackage(user, packageId, changes) {
    if (!user.can(P.PACKAGE_MANAGE)) throw new ForbiddenError('Only the Admin edits sponsorship packages.');
    const pkg = await this.#sponsorships.findPackage(packageId);
    if (!pkg) throw new NotFoundError('Package not found.');
    await this.#sponsorships.updatePackage(packageId, pkg.applyChanges(changes));
    return this.#sponsorships.findPackage(packageId);
  }

  /**
   * FR-SPN-02 / UC-15 steps 2-3: the contract is accepted and the time recorded;
   * the sponsorship waits for payment. A free package (Media Partner) is active at once.
   */
  async choose(user, { eventId, packageId, acceptTerms }) {
    if (!user.can(P.SPONSORSHIP_BUY)) throw new ForbiddenError('Only sponsors buy sponsorship packages.');
    if (acceptTerms !== true) throw new ValidationError('acceptTerms: accept the contract terms to continue', { field: 'acceptTerms' });
    await this.#openEvent(eventId);
    const pkg = await this.#sponsorships.findPackage(packageId, null, { eventId });
    if (!pkg) throw new NotFoundError('Package not found.');
    const mine = await this.#sponsorships.list({ sponsorId: user.getId(), eventId });
    if (mine.some((s) => s.status !== Sponsorship.STATUS.CANCELLED)) {
      throw new ConflictError('You already sponsor this event. Cancel that sponsorship first to choose another package.');
    }
    if (pkg.isSoldOut()) throw new ConflictError('Package sold out');

    // The trigger re-checks the slots under a lock, so a race for the last one has one winner.
    const id = await this.#sponsorships.withTransaction(async (client) => {
      const created = await this.#sponsorships.create({ sponsorId: user.getId(), eventId, packageId }, client);
      if (pkg.isFree()) await this.#sponsorships.activate(created, client);
      return created;
    });
    const sponsorship = await this.#sponsorships.findById(id);
    if (sponsorship.isActive()) await this.#announceActive(sponsorship);
    this.#live.publish(`event:${eventId}`, 'sponsors', { eventId });
    return sponsorship;
  }

  // UC-16: the sponsor's own sponsorships with their deliverables.
  async mine(user) {
    return this.#sponsorships.list({ sponsorId: user.getId() });
  }

  /** Before paying, a sponsor may withdraw (e.g. to pick another package). */
  async cancel(user, sponsorshipId) {
    const sponsorship = await this.#sponsorships.findById(sponsorshipId);
    if (!sponsorship || sponsorship.sponsorId !== user.getId()) throw new NotFoundError('Sponsorship not found.');
    if (!sponsorship.isPendingPayment()) {
      throw new RuleViolationError(sponsorship.isActive() ? 'An active sponsorship is under contract; ask the organizer to cancel it.' : 'This sponsorship is already cancelled.');
    }
    await this.#sponsorships.cancel(sponsorshipId);
    this.#live.publish(`event:${sponsorship.eventId}`, 'sponsors', { eventId: sponsorship.eventId });
    return this.#sponsorships.findById(sponsorshipId);
  }

  // FR-SPN-04: the organizer sees their events' sponsors; the Admin sees all.
  async forManager(user, { eventId = null, status = null } = {}) {
    if (user.can(P.PAYMENT_VIEW_ALL)) return this.#sponsorships.list({ eventId, status });
    if (user.can(P.SPONSORSHIP_MANAGE)) return this.#sponsorships.list({ organizerId: user.getId(), eventId, status });
    throw new ForbiddenError('You cannot manage sponsorships.');
  }

  /** FR-SPN-04: Pending, In progress or Delivered; the sponsor sees it live. */
  async setDeliverable(user, deliverableId, status) {
    if (!Sponsorship.DELIVERABLE_STATUS.includes(status)) {
      throw new ValidationError('status: must be pending, in_progress or delivered', { field: 'status' });
    }
    const deliverable = await this.#sponsorships.findDeliverable(deliverableId);
    const sponsorship = deliverable ? await this.#sponsorships.findById(deliverable.sponsorshipId) : null;
    if (!sponsorship || !sponsorship.isVisibleTo(user)) throw new NotFoundError('Deliverable not found.');
    if (!sponsorship.canBeManagedBy(user)) throw new ForbiddenError('Only the organizer of this event or the Admin can update deliverables.');
    if (!sponsorship.isActive()) throw new RuleViolationError('This sponsorship is no longer active.');

    if (deliverable.status !== status) {
      await this.#sponsorships.updateDeliverable(deliverableId, status, user.getId());
      this.#live.publish(`user:${sponsorship.sponsorId}`, 'sponsorship', { sponsorshipId: sponsorship.id });
      if (status === 'delivered') {
        await this.#notify.notifyUsers([sponsorship.sponsorId], {
          kind: 'deliverable_delivered',
          title: 'Deliverable delivered',
          body: `${deliverable.description} is done for your ${sponsorship.packageName} sponsorship of ${sponsorship.eventTitle}.`,
          link: '/sponsor/deliverables',
        });
      }
    }
    return this.#sponsorships.findById(sponsorship.id);
  }

  // ---- helpers ----------------------------------------------------------------------

  async #openEvent(eventId) {
    const event = await this.#events.findById(eventId);
    if (!event || event.status === 'draft') throw new NotFoundError('Event not found.');
    if (!OPEN_EVENT.has(event.status)) throw new RuleViolationError('Only published or ongoing events take sponsors.');
    return event;
  }

  async #announceActive(sponsorship) {
    await this.#notify.notifyUsers([sponsorship.sponsorId], {
      kind: 'sponsorship_activated',
      title: 'Sponsorship active',
      body: `Your ${sponsorship.packageName} sponsorship of ${sponsorship.eventTitle} is active; track its deliverables.`,
      link: '/sponsor/deliverables',
    });
  }
}

module.exports = SponsorshipService;
