// Platform-wide settings (one row in app_settings). Eventide hosts many
// independent events, so nothing here belongs to a single event.
class PlatformSettings {
  #seatHoldHours;

  constructor({ seatHoldHours }) {
    this.#seatHoldHours = seatHoldHours;
  }

  static fromRow(row) {
    return new PlatformSettings({ seatHoldHours: row.seat_hold_hours });
  }

  // FR-REG-01: how long an unpaid registration keeps its seat.
  get seatHoldHours() {
    return this.#seatHoldHours;
  }

  toPublicJSON() {
    return { seatHoldHours: this.#seatHoldHours };
  }
}

module.exports = PlatformSettings;
