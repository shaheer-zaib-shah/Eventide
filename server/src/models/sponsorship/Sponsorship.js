// One sponsor's package for one event (FR-SPN-02..04): PENDING_PAYMENT until
// its payment is verified, then ACTIVE with a deliverable per benefit.
const P = require('../users/permissions');

const STATUS = Object.freeze({ PENDING_PAYMENT: 'pending_payment', ACTIVE: 'active', CANCELLED: 'cancelled' });
const DELIVERABLE_STATUS = Object.freeze(['pending', 'in_progress', 'delivered']);

class Sponsorship {
  #id;
  #sponsor;
  #event;
  #pkg;
  #price;
  #status;
  #termsAcceptedAt;
  #activatedAt;
  #cancelledAt;
  #deliverables;

  // sponsor: { id, name, companyName }; event: { id, title, startsAt, status, organizerId, organizerName }
  // pkg: { id, name, benefits }; deliverables: [{ id, description, status, updatedAt }]
  constructor({ id, sponsor, event, pkg, price, status, termsAcceptedAt, activatedAt = null, cancelledAt = null, deliverables = [] }) {
    this.#id = id;
    this.#sponsor = sponsor;
    this.#event = event;
    this.#pkg = pkg;
    this.#price = Number(price);
    this.#status = status;
    this.#termsAcceptedAt = termsAcceptedAt;
    this.#activatedAt = activatedAt;
    this.#cancelledAt = cancelledAt;
    this.#deliverables = deliverables.map((d) => ({ ...d }));
  }

  get id() {
    return this.#id;
  }

  get status() {
    return this.#status;
  }

  get price() {
    return this.#price;
  }

  get sponsorId() {
    return this.#sponsor.id;
  }

  get eventId() {
    return this.#event.id;
  }

  get eventTitle() {
    return this.#event.title;
  }

  get organizerId() {
    return this.#event.organizerId;
  }

  get packageName() {
    return this.#pkg.name;
  }

  get benefits() {
    return [...(this.#pkg.benefits ?? [])];
  }

  isPendingPayment() {
    return this.#status === STATUS.PENDING_PAYMENT;
  }

  isActive() {
    return this.#status === STATUS.ACTIVE;
  }

  // The event's organizer, or the Admin.
  canBeManagedBy(user) {
    return user.can(P.PAYMENT_VIEW_ALL) || (user.can(P.SPONSORSHIP_MANAGE) && user.getId() === this.organizerId);
  }

  isVisibleTo(user) {
    return user.getId() === this.sponsorId || this.canBeManagedBy(user);
  }

  progress() {
    const done = this.#deliverables.filter((d) => d.status === 'delivered').length;
    return { delivered: done, total: this.#deliverables.length };
  }

  toJSON() {
    return {
      id: this.#id,
      status: this.#status,
      price: this.#price,
      termsAcceptedAt: this.#termsAcceptedAt,
      activatedAt: this.#activatedAt,
      cancelledAt: this.#cancelledAt,
      sponsor: { ...this.#sponsor },
      event: { ...this.#event },
      package: { id: this.#pkg.id, name: this.#pkg.name },
      deliverables: this.#deliverables.map((d) => ({ ...d })),
      progress: this.progress(),
    };
  }
}

Sponsorship.STATUS = STATUS;
Sponsorship.DELIVERABLE_STATUS = DELIVERABLE_STATUS;

module.exports = Sponsorship;
