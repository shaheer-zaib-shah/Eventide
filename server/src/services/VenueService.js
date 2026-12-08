// Venue management (FR-EV-08) and the venue day timeline (FR-EV-09).
const { NotFoundError, ConflictError, RuleViolationError } = require('../errors');
const config = require('../config/env');

class VenueService {
  #venues;
  #timeZone;

  constructor({ venueRepository, timeZone = config.timeZone }) {
    this.#venues = venueRepository;
    this.#timeZone = timeZone;
  }

  async list({ includeArchived = false } = {}) {
    return this.#venues.list({ includeArchived });
  }

  async getById(venueId) {
    const venue = await this.#venues.findById(venueId);
    if (!venue) throw new NotFoundError('Venue not found.');
    return venue;
  }

  async create(data) {
    return this.#venues.create(data);
  }

  // A capacity cut may not leave an upcoming event without enough seats (FR-EV-04).
  async update(venueId, changes) {
    const venue = await this.getById(venueId);
    if (changes.capacity !== undefined && changes.capacity < venue.capacity) {
      const largest = await this.#venues.largestFutureBooking(venueId);
      if (largest && largest.seats > changes.capacity) {
        throw new RuleViolationError(
          `${largest.title} needs ${largest.seats} seats in ${venue.name}, so its capacity cannot go below ${largest.seats}.`,
          { field: 'capacity' }
        );
      }
    }
    return this.#venues.update(venueId, changes);
  }

  // FR-EV-08: a venue with upcoming bookings cannot be deleted. One that was
  // only used in the past is archived, so old events keep their venue.
  async remove(venueId) {
    const venue = await this.getById(venueId);
    const { future, total } = await this.#venues.bookingCounts(venueId);
    if (future > 0) {
      throw new ConflictError(
        `${venue.name} has ${future} upcoming booking${future === 1 ? '' : 's'} and cannot be deleted. Move or cancel ${future === 1 ? 'it' : 'them'} first.`,
        { bookings: future }
      );
    }
    if (total > 0) {
      await this.#venues.archive(venueId);
      return { archived: true };
    }
    await this.#venues.delete(venueId);
    return { deleted: true };
  }

  // FR-EV-09: every venue with the rounds booked on `date`, in start order.
  async scheduleFor(date) {
    const { venues, rounds } = await this.#venues.schedule(date, this.#timeZone);
    const byVenue = new Map(venues.map((v) => [v.id, { venue: v.toPublicJSON(), rounds: [] }]));
    for (const r of rounds) {
      const lane = byVenue.get(r.venue_id);
      if (!lane) continue; // archived venue: its old rounds are not shown
      lane.rounds.push({
        roundId: r.round_id,
        roundName: r.round_name,
        eventId: r.event_id,
        eventTitle: r.event_title,
        status: r.status,
        organizerId: r.organizer_id,
        startsAt: r.starts_at.toISOString(),
        endsAt: r.ends_at.toISOString(),
      });
    }
    return { date, timeZone: this.#timeZone, venues: [...byVenue.values()] };
  }
}

module.exports = VenueService;
