// A place that rounds can book (FR-EV-08).
class Venue {
  #id;
  #name;
  #type;
  #capacity;
  #location;
  #facilities;
  #isArchived;

  constructor({ id, name, type, capacity, location, facilities = [], isArchived = false }) {
    this.#id = id;
    this.#name = name;
    this.#type = type;
    this.#capacity = capacity;
    this.#location = location;
    this.#facilities = [...facilities];
    this.#isArchived = isArchived;
  }

  static fromRow(row) {
    return new Venue({
      id: row.venue_id,
      name: row.name,
      type: row.venue_type,
      capacity: row.capacity,
      location: row.location,
      facilities: row.facilities || [],
      isArchived: row.is_archived,
    });
  }

  get id() {
    return this.#id;
  }

  get name() {
    return this.#name;
  }

  get capacity() {
    return this.#capacity;
  }

  get isArchived() {
    return this.#isArchived;
  }

  // BR-02: can this venue hold `seats` people?
  canSeat(seats) {
    return seats <= this.#capacity;
  }

  toPublicJSON() {
    return {
      id: this.#id,
      name: this.#name,
      type: this.#type,
      capacity: this.#capacity,
      location: this.#location,
      facilities: [...this.#facilities],
      isArchived: this.#isArchived,
    };
  }
}

module.exports = Venue;
