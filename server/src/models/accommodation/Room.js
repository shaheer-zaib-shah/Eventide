// A hostel room (SRS 3.9). Each room is for one gender; its type fixes how
// many guests it holds. `taken` maps a night ('YYYY-MM-DD') to the guests in
// the room that night, when the repository loaded it.
const { ValidationError } = require('../../errors');

const TYPES = Object.freeze(['single', 'double', 'dormitory']);
const GENDERS = Object.freeze(['male', 'female']);
const DORM = Object.freeze({ min: 3, max: 12 });

class Room {
  #id;
  #name;
  #type;
  #capacity;
  #gender;
  #isActive;
  #taken;

  constructor({ id = null, name, type, capacity, gender, isActive = true, taken = new Map() }) {
    this.#id = id;
    this.#name = name;
    this.#type = type;
    this.#capacity = capacity;
    this.#gender = gender;
    this.#isActive = isActive;
    this.#taken = taken;
  }

  /** The capacity a type needs: Single 1, Double 2, Dormitory 3 to 12 (default 8). */
  static capacityFor(type, requested = null) {
    if (type === 'single') return 1;
    if (type === 'double') return 2;
    const capacity = requested ?? 8;
    if (!Number.isInteger(capacity) || capacity < DORM.min || capacity > DORM.max) {
      throw new ValidationError(`capacity: a dormitory holds ${DORM.min} to ${DORM.max} guests`, { field: 'capacity' });
    }
    return capacity;
  }

  get id() {
    return this.#id;
  }

  get name() {
    return this.#name;
  }

  get type() {
    return this.#type;
  }

  get capacity() {
    return this.#capacity;
  }

  get gender() {
    return this.#gender;
  }

  get isActive() {
    return this.#isActive;
  }

  takenOn(night) {
    return this.#taken.get(night) ?? 0;
  }

  freeOn(night) {
    return Math.max(0, this.#capacity - this.takenOn(night));
  }

  /** FR-ACC-03: open, of this type and gender, with a place on every night. */
  fits({ type, gender }, nights) {
    return this.#isActive && this.#type === type && this.#gender === gender && nights.every((night) => this.freeOn(night) > 0);
  }

  /** Guests across these nights: the allocator prefers the fullest room that fits. */
  load(nights) {
    return nights.reduce((sum, night) => sum + this.takenOn(night), 0);
  }

  toJSON(night = null) {
    const json = { id: this.#id, name: this.#name, type: this.#type, capacity: this.#capacity, gender: this.#gender, isActive: this.#isActive };
    return night ? { ...json, guestsTonight: this.takenOn(night), freeTonight: this.#isActive ? this.freeOn(night) : 0 } : json;
  }
}

Room.TYPES = TYPES;
Room.GENDERS = GENDERS;
Room.DORM = DORM;

module.exports = Room;
