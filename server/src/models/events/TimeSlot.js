// A half-open time range [start, end). Rounds book venues by TimeSlot, so the
// clash rule (BR-01) is one method here: start < other.end AND other.start < end.
// Back-to-back slots (12:00 end, 12:00 start) therefore do not overlap.
const config = require('../../config/env');

class TimeSlot {
  #start;
  #end;

  constructor(start, end) {
    const s = new Date(start);
    const e = new Date(end);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) {
      throw new TypeError('TimeSlot needs two valid dates');
    }
    this.#start = s;
    this.#end = e;
  }

  get start() {
    return new Date(this.#start);
  }

  get end() {
    return new Date(this.#end);
  }

  isValid() {
    return this.#end > this.#start;
  }

  overlaps(other) {
    return this.#start < other.end && other.start < this.#end;
  }

  // True when `other` lies completely inside this slot (FR-EV-05: rounds inside the event).
  contains(other) {
    return this.#start <= other.start && other.end <= this.#end;
  }

  equals(other) {
    return this.#start.getTime() === other.start.getTime() && this.#end.getTime() === other.end.getTime();
  }

  durationMinutes() {
    return Math.round((this.#end - this.#start) / 60000);
  }

  // "09:00–12:00 on 12 Mar 2027" (same day) or "12 Mar 2027 22:00 – 13 Mar 2027 02:00".
  describe(timeZone = config.timeZone) {
    const day = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone });
    const time = (d) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone });
    if (day(this.#start) === day(this.#end)) {
      return `${time(this.#start)}–${time(this.#end)} on ${day(this.#start)}`;
    }
    return `${day(this.#start)} ${time(this.#start)} – ${day(this.#end)} ${time(this.#end)}`;
  }

  toJSON() {
    return { startsAt: this.#start.toISOString(), endsAt: this.#end.toISOString() };
  }
}

module.exports = TimeSlot;
