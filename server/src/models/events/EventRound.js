// A stage of an event (FR-EV-05). A round books one venue for one TimeSlot and
// has the scoring criteria judges use in Module 5.
const TimeSlot = require('./TimeSlot');

const WEIGHT_TOTAL = 100;

class Criterion {
  #id;
  #name;
  #maxMarks;
  #weight;

  constructor({ id = null, name, maxMarks, weight }) {
    this.#id = id;
    this.#name = name;
    this.#maxMarks = Number(maxMarks);
    this.#weight = Number(weight);
  }

  static fromRow(row) {
    return new Criterion({ id: row.criterion_id, name: row.name, maxMarks: row.max_marks, weight: row.weight });
  }

  get id() {
    return this.#id;
  }

  get name() {
    return this.#name;
  }

  get maxMarks() {
    return this.#maxMarks;
  }

  get weight() {
    return this.#weight;
  }

  toPublicJSON() {
    return { id: this.#id, name: this.#name, maxMarks: this.#maxMarks, weight: this.#weight };
  }
}

class EventRound {
  #id;
  #eventId;
  #name;
  #order;
  #slot;
  #venue;
  #criteria;
  #resultsPublished;

  constructor({ id, eventId, name, order, slot, venue, criteria = [], resultsPublished = false }) {
    this.#id = id;
    this.#eventId = eventId;
    this.#name = name;
    this.#order = order;
    this.#slot = slot;
    this.#venue = venue; // { id, name }
    this.#criteria = criteria;
    this.#resultsPublished = resultsPublished;
  }

  static fromRow(row, criteria = []) {
    return new EventRound({
      id: row.round_id,
      eventId: row.event_id,
      name: row.name,
      order: row.round_order,
      slot: new TimeSlot(row.starts_at, row.ends_at),
      venue: { id: row.venue_id, name: row.venue_name },
      criteria,
      resultsPublished: row.results_published,
    });
  }

  // FR-EV-05: the weights of a round's criteria must add up to exactly 100.
  static weightsAreValid(criteria) {
    const total = criteria.reduce((sum, c) => sum + Number(c.weight), 0);
    return Math.abs(total - WEIGHT_TOTAL) < 0.001;
  }

  static weightTotal(criteria) {
    return Math.round(criteria.reduce((sum, c) => sum + Number(c.weight), 0) * 100) / 100;
  }

  get id() {
    return this.#id;
  }

  get name() {
    return this.#name;
  }

  get order() {
    return this.#order;
  }

  get slot() {
    return this.#slot;
  }

  get venue() {
    return { ...this.#venue };
  }

  get resultsPublished() {
    return this.#resultsPublished;
  }

  get criteria() {
    return [...this.#criteria];
  }

  hasValidCriteria() {
    return this.#criteria.length > 0 && EventRound.weightsAreValid(this.#criteria);
  }

  toPublicJSON() {
    return {
      id: this.#id,
      eventId: this.#eventId,
      name: this.#name,
      order: this.#order,
      ...this.#slot.toJSON(),
      venue: { ...this.#venue },
      criteria: this.#criteria.map((c) => c.toPublicJSON()),
      resultsPublished: this.#resultsPublished,
    };
  }
}

EventRound.WEIGHT_TOTAL = WEIGHT_TOTAL;

module.exports = { EventRound, Criterion };
