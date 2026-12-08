// The one home of the venue booking rules (SDS 3.6, extracted from
// EventController): a round may book a venue only if the venue is in use,
// no other active round overlaps it there (BR-01) and it seats the event (BR-02).
// Used by event creation, adding rounds and every time or venue change.
const TimeSlot = require('../models/events/TimeSlot');
const { ConflictError, RuleViolationError, ValidationError } = require('../errors');

class VenueScheduler {
  #venues;

  constructor({ venueRepository }) {
    this.#venues = venueRepository;
  }

  // Groups booking rows into Map<venueId, Booking[]>, each booking holding its TimeSlot.
  static groupByVenue(rows) {
    const byVenue = new Map();
    for (const row of rows) {
      const booking = {
        roundId: row.round_id,
        roundName: row.round_name,
        eventId: row.event_id,
        eventTitle: row.event_title,
        slot: new TimeSlot(row.starts_at, row.ends_at),
      };
      if (!byVenue.has(row.venue_id)) byVenue.set(row.venue_id, []);
      byVenue.get(row.venue_id).push(booking);
    }
    return byVenue;
  }

  // The first booking in `venueId` that overlaps `slot`, or null. Rounds being
  // moved are ignored, so a round never clashes with its own old slot.
  static findClash(bookingsByVenue, venueId, slot, ignoreRoundIds = []) {
    const ignored = new Set(ignoreRoundIds);
    for (const booking of bookingsByVenue.get(venueId) ?? []) {
      if (ignored.has(booking.roundId)) continue;
      if (booking.slot.overlaps(slot)) return booking;
    }
    return null;
  }

  static clashError(venue, booking) {
    const round = booking.roundName === 'Main' ? '' : ` (${booking.roundName})`;
    return new ConflictError(`${venue.name} is booked ${booking.slot.describe()} by ${booking.eventTitle}${round}.`, {
      field: 'venueId',
      clash: {
        eventId: booking.eventId,
        eventTitle: booking.eventTitle,
        roundName: booking.roundName,
        ...booking.slot.toJSON(),
      },
    });
  }

  // BR-02: throws when `venue` cannot seat `seats` people.
  static assertCapacity(venue, seats, seatsLabel) {
    if (!venue.canSeat(seats)) {
      throw new RuleViolationError(`${venue.name} seats ${venue.capacity}, but this event needs ${seats} (${seatsLabel}).`, {
        field: 'venueId',
      });
    }
  }

  // Checks one booking and returns the venue. `client` lets a caller run the
  // check inside its own transaction.
  async assertCanBook({ venueId, slot, seats, seatsLabel, ignoreRoundIds = [] }, client = null) {
    const venue = await this.#venues.findById(venueId, client);
    if (!venue) throw new ValidationError('venueId: venue not found', { field: 'venueId' });
    if (venue.isArchived) {
      throw new RuleViolationError(`${venue.name} is archived and takes no new bookings.`, { field: 'venueId' });
    }
    const bookings = VenueScheduler.groupByVenue(await this.#venues.bookingsNear(venueId, slot, client));
    const clash = VenueScheduler.findClash(bookings, venueId, slot, ignoreRoundIds);
    if (clash) throw VenueScheduler.clashError(venue, clash);
    VenueScheduler.assertCapacity(venue, seats, seatsLabel);
    return venue;
  }
}

module.exports = VenueScheduler;
