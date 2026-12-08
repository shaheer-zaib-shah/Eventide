const Event = require('../models/events/Event');
const TimeSlot = require('../models/events/TimeSlot');
const { ConflictError, RuleViolationError, ValidationError } = require('../errors');

class EventController {
  #eventService;
  #venueRepository;

  constructor({ eventService, venueRepository }) {
    this.#eventService = eventService;
    this.#venueRepository = venueRepository;
  }

  // GET /api/events?category=&q=&page=&pageSize= — public browse (FR-EV-07).
  browse = async (req, res) => {
    const { category, q, page, pageSize } = req.validatedQuery;
    const { events, total } = await this.#eventService.browse({
      category: category || null,
      q: q || null,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });
    res.json({ events: events.map((e) => e.toSummaryJSON()), page, pageSize, total });
  };

  // GET /api/events/:id — public unless still a draft.
  show = async (req, res) => {
    const event = await this.#eventService.getForViewer(req.params.id, req.user ?? null);
    res.json({ event: event.toPublicJSON() });
  };

  // POST /api/events (Organizer) — FR-EV-01..04
  create = async (req, res) => {
    const data = req.body;

    // Venue booking checks (BR-01 clash, BR-02 capacity).
    const venue = await this.#venueRepository.findById(data.venueId);
    if (!venue) throw new ValidationError('venueId: venue not found', { field: 'venueId' });
    if (venue.isArchived) {
      throw new RuleViolationError(`${venue.name} is archived and takes no new bookings.`, { field: 'venueId' });
    }
    const slot = new TimeSlot(data.startsAt, data.endsAt);
    const bookings = await this.#venueRepository.bookingsNear(venue.id, slot);
    for (const b of bookings) {
      if (slot.start < b.ends_at && b.starts_at < slot.end) {
        const taken = new TimeSlot(b.starts_at, b.ends_at);
        throw new ConflictError(`${venue.name} is booked ${taken.describe()} by ${b.event_title}.`, {
          field: 'venueId',
          clash: { eventId: b.event_id, eventTitle: b.event_title, roundName: b.round_name, ...taken.toJSON() },
        });
      }
    }
    const seats = Event.seatsNeeded(data);
    if (!venue.canSeat(seats)) {
      throw new RuleViolationError(
        `${venue.name} seats ${venue.capacity}, but this event needs ${seats} (${Event.describeSeats(data)}).`,
        { field: 'venueId' }
      );
    }

    const event = await this.#eventService.createEvent(req.user, data);
    res.status(201).json({ event: event.toPublicJSON() });
  };

  // POST /api/events/:id/rounds (Organizer, own event) — FR-EV-05
  addRound = async (req, res) => {
    const data = req.body;
    const event = await this.#eventService.getManageable(req.user, req.params.id);

    // Venue booking checks again (same rules as create).
    const venue = await this.#venueRepository.findById(data.venueId);
    if (!venue) throw new ValidationError('venueId: venue not found', { field: 'venueId' });
    if (venue.isArchived) {
      throw new RuleViolationError(`${venue.name} is archived and takes no new bookings.`, { field: 'venueId' });
    }
    const slot = new TimeSlot(data.startsAt, data.endsAt);
    const bookings = await this.#venueRepository.bookingsNear(venue.id, slot);
    for (const b of bookings) {
      if (slot.start < b.ends_at && b.starts_at < slot.end) {
        const taken = new TimeSlot(b.starts_at, b.ends_at);
        throw new ConflictError(`${venue.name} is booked ${taken.describe()} by ${b.event_title}.`, {
          field: 'venueId',
          clash: { eventId: b.event_id, eventTitle: b.event_title, roundName: b.round_name, ...taken.toJSON() },
        });
      }
    }
    const seats = event.seatsNeeded();
    if (!venue.canSeat(seats)) {
      throw new RuleViolationError(
        `${venue.name} seats ${venue.capacity}, but this event needs ${seats}.`,
        { field: 'venueId' }
      );
    }

    const updated = await this.#eventService.addRound(req.user, req.params.id, data);
    res.status(201).json({ event: updated.toPublicJSON() });
  };
}

module.exports = EventController;
