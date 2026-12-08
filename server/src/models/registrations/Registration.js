// One entry in an event (SRS 3.3, SDS 3.2): a participant alone or a team.
// Subclasses say how many seats the entry takes and which rules apply to its
// shape; the rules every entry shares are checked once here (Template Method).
const { ConflictError, RuleViolationError } = require('../../errors');

const STATUS = Object.freeze({
  PENDING_PAYMENT: 'pending_payment',
  CONFIRMED: 'confirmed',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
});
const ACTIVE = Object.freeze([STATUS.PENDING_PAYMENT, STATUS.CONFIRMED]);

class Registration {
  #id;
  #event;
  #status;
  #holdExpiresAt;
  #createdAt;
  #cancelledAt;

  // event: { id, title, startsAt, endsAt, fee, type, status } (a summary is enough)
  constructor({ id = null, event, status = STATUS.PENDING_PAYMENT, holdExpiresAt = null, createdAt = null, cancelledAt = null }) {
    if (new.target === Registration) throw new Error('Registration is abstract; use a subclass.');
    this.#id = id;
    this.#event = event;
    this.#status = status;
    this.#holdExpiresAt = holdExpiresAt ? new Date(holdExpiresAt) : null;
    this.#createdAt = createdAt;
    this.#cancelledAt = cancelledAt;
  }

  // ---- what each kind defines ---------------------------------------------------

  /** @returns {'individual' | 'team'} */
  kind() {
    throw new Error(`${this.constructor.name} must implement kind()`);
  }

  /** People this entry brings: 1, or the team size. */
  seatCount() {
    throw new Error(`${this.constructor.name} must implement seatCount()`);
  }

  /** @returns {{ id: number, fullName: string, email: string, isLeader: boolean }[]} */
  members() {
    throw new Error(`${this.constructor.name} must implement members()`);
  }

  /** The person who may cancel it. */
  ownerId() {
    throw new Error(`${this.constructor.name} must implement ownerId()`);
  }

  // Rules about the entry's own shape (team size). None by default.
  // eslint-disable-next-line no-unused-vars -- documented signature for subclasses
  validateShape(event) {}

  // Rules about names other entries may already use (team name). None by default.
  // eslint-disable-next-line no-unused-vars -- documented signature for subclasses
  validateNames(existing) {}

  // ---- shared rules -------------------------------------------------------------

  /**
   * FR-REG-01..05 for a new entry, in the order the SRS lists them.
   * @param {import('../events/Event')} event
   * @param {{ activeMembers: Map<number, object>, teamNameTaken?: boolean, entriesLeft: number }} existing
   */
  validate(event, existing) {
    if (!event.isRegistrationOpen()) {
      throw new RuleViolationError(
        event.status === 'published'
          ? 'Registration for this event has closed: its first round has started.'
          : `This event is ${event.status}, so it is not open for registration.`
      );
    }
    if (event.type !== this.kind()) {
      throw new RuleViolationError(
        event.type === 'team' ? 'This is a team event: register with a team name and members.' : 'This is an individual event: register on your own, without a team.'
      );
    }
    this.validateShape(event);
    for (const member of this.members()) {
      if (existing.activeMembers.has(member.id)) {
        throw new ConflictError(
          member.id === this.ownerId()
            ? 'You are already registered for this event.'
            : `${member.fullName} (${member.email}) is already registered for this event.`,
          { field: member.id === this.ownerId() ? null : 'memberEmails', userId: member.id }
        );
      }
    }
    this.validateNames(existing);
    if (existing.entriesLeft <= 0) throw new RuleViolationError('Event is full.');
  }

  // ---- state ----------------------------------------------------------------------

  get id() {
    return this.#id;
  }

  get eventId() {
    return this.#event.id;
  }

  get event() {
    return { ...this.#event };
  }

  get status() {
    return this.#status;
  }

  get holdExpiresAt() {
    return this.#holdExpiresAt;
  }

  isActive() {
    return ACTIVE.includes(this.#status);
  }

  hasMember(userId) {
    return this.members().some((m) => m.id === userId);
  }

  memberIds() {
    return this.members().map((m) => m.id);
  }

  canBeCancelledBy(user) {
    return user.getId() === this.ownerId();
  }

  // FR-REG-07: only before the event starts, and only while it is still active.
  assertCancellable(now = new Date()) {
    if (!this.isActive()) throw new RuleViolationError(`This registration is already ${this.#status.replace('_', ' ')}.`);
    if (new Date(this.#event.startsAt) <= now) {
      throw new RuleViolationError('The event has already started, so this registration can no longer be cancelled.');
    }
  }

  toJSON() {
    return {
      id: this.#id,
      kind: this.kind(),
      status: this.#status,
      seatCount: this.seatCount(),
      holdExpiresAt: this.#holdExpiresAt,
      createdAt: this.#createdAt,
      cancelledAt: this.#cancelledAt,
      event: { ...this.#event },
      members: this.members(),
    };
  }
}

Registration.STATUS = STATUS;
Registration.ACTIVE = ACTIVE;

module.exports = Registration;
