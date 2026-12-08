// The current NASCON edition's settings (one row in app_settings).
class ConventionSettings {
  #name;
  #startsOn;
  #endsOn;
  #seatHoldHours;

  constructor({ name, startsOn, endsOn, seatHoldHours }) {
    this.#name = name;
    this.#startsOn = startsOn;
    this.#endsOn = endsOn;
    this.#seatHoldHours = seatHoldHours;
  }

  static fromRow(row) {
    return new ConventionSettings({
      name: row.convention_name,
      startsOn: row.convention_starts_on,
      endsOn: row.convention_ends_on,
      seatHoldHours: row.seat_hold_hours,
    });
  }

  get name() {
    return this.#name;
  }

  get startsOn() {
    return this.#startsOn;
  }

  get endsOn() {
    return this.#endsOn;
  }

  get seatHoldHours() {
    return this.#seatHoldHours;
  }

  // True when the date ('YYYY-MM-DD') falls inside the convention (FR-EV-02, FR-ACC-01).
  includesDate(date) {
    return date >= this.#startsOn && date <= this.#endsOn;
  }

  toPublicJSON() {
    return {
      name: this.#name,
      startsOn: this.#startsOn,
      endsOn: this.#endsOn,
      seatHoldHours: this.#seatHoldHours,
    };
  }
}

module.exports = ConventionSettings;
