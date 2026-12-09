// A participant's request for a hostel stay (FR-ACC-01, FR-ACC-02). The stay
// is counted in nights: check-in to check-out, check-out by 12:00 noon.
const { RuleViolationError, ValidationError } = require('../../errors');

const STATUS = Object.freeze({
  PENDING_PAYMENT: 'pending_payment',
  WAITLISTED: 'waitlisted',
  ALLOCATED: 'allocated',
  CHECKED_IN: 'checked_in',
  CHECKED_OUT: 'checked_out',
  CANCELLED: 'cancelled',
});

const ACTIVE = new Set([STATUS.PENDING_PAYMENT, STATUS.WAITLISTED, STATUS.ALLOCATED, STATUS.CHECKED_IN]);
const DAY_MS = 24 * 60 * 60 * 1000;

// 'YYYY-MM-DD' to a UTC day number, so time zones never shift a date.
const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
const fromDayNumber = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);

class AccommodationRequest {
  #id;
  #participant;
  #roomType;
  #checkIn;
  #checkOut;
  #pricePerNight;
  #status;
  #allocation;
  #createdAt;

  // participant: { id, name, gender, university }; allocation: { id, room: { id, name }, allocatedBy, checkedInAt, checkedOutAt } | null
  constructor({ id = null, participant, roomType, checkIn, checkOut, pricePerNight, status = STATUS.PENDING_PAYMENT, allocation = null, createdAt = null }) {
    this.#id = id;
    this.#participant = participant;
    this.#roomType = roomType;
    this.#checkIn = checkIn;
    this.#checkOut = checkOut;
    this.#pricePerNight = Number(pricePerNight);
    this.#status = status;
    this.#allocation = allocation;
    this.#createdAt = createdAt;
  }

  /** Nights between two dates ('YYYY-MM-DD'). */
  static nightsBetween(checkIn, checkOut) {
    return dayNumber(checkOut) - dayNumber(checkIn);
  }

  /** Every night of a stay, as dates: 19 to 22 Dec gives the 19th, 20th and 21st. */
  static nightsOf(checkIn, checkOut) {
    const first = dayNumber(checkIn);
    return Array.from({ length: Math.max(0, dayNumber(checkOut) - first) }, (_, i) => fromDayNumber(first + i));
  }

  /** FR-ACC-02: price per night × nights. */
  static charge(pricePerNight, checkIn, checkOut) {
    return Number(pricePerNight) * AccommodationRequest.nightsBetween(checkIn, checkOut);
  }

  /**
   * FR-ACC-01 (decision 2026-12-10): check-in no earlier than the day before
   * the first confirmed event, check-out by noon the day after the last.
   * @param {{ earliestCheckIn: string|null, latestCheckOut: string|null }} window
   */
  static checkDates(window, checkIn, checkOut) {
    if (!window?.earliestCheckIn) throw new RuleViolationError('You need a confirmed registration in an event before asking for a room.');
    if (AccommodationRequest.nightsBetween(checkIn, checkOut) < 1) {
      throw new ValidationError('checkOut: must be at least one night after check-in', { field: 'checkOut' });
    }
    if (checkIn < window.earliestCheckIn) {
      throw new RuleViolationError(`checkIn: you can check in from ${window.earliestCheckIn}, the day before your first event`, { field: 'checkIn' });
    }
    if (checkOut > window.latestCheckOut) {
      throw new RuleViolationError(`checkOut: you must check out by 12:00 noon on ${window.latestCheckOut}, the day after your last event`, { field: 'checkOut' });
    }
  }

  get id() {
    return this.#id;
  }

  get participantId() {
    return this.#participant.id;
  }

  get participant() {
    return { ...this.#participant };
  }

  get roomType() {
    return this.#roomType;
  }

  get checkIn() {
    return this.#checkIn;
  }

  get checkOut() {
    return this.#checkOut;
  }

  get nights() {
    return AccommodationRequest.nightsBetween(this.#checkIn, this.#checkOut);
  }

  nightList() {
    return AccommodationRequest.nightsOf(this.#checkIn, this.#checkOut);
  }

  get pricePerNight() {
    return this.#pricePerNight;
  }

  get amount() {
    return this.#pricePerNight * this.nights;
  }

  get status() {
    return this.#status;
  }

  get allocation() {
    return this.#allocation ? { ...this.#allocation } : null;
  }

  isActive() {
    return ACTIVE.has(this.#status);
  }

  /** Withdrawn by the participant before a room was given. */
  canBeCancelled() {
    return this.#status === STATUS.PENDING_PAYMENT || this.#status === STATUS.WAITLISTED;
  }

  toJSON() {
    return {
      id: this.#id,
      participant: { ...this.#participant },
      roomType: this.#roomType,
      checkIn: this.#checkIn,
      checkOut: this.#checkOut,
      nights: this.nights,
      pricePerNight: this.#pricePerNight,
      amount: this.amount,
      status: this.#status,
      allocation: this.allocation,
      createdAt: this.#createdAt,
    };
  }
}

AccommodationRequest.STATUS = STATUS;

module.exports = AccommodationRequest;
