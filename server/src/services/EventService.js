// Events and rounds (FR-EV-01, FR-EV-05, FR-EV-07). Venue booking rules are
// delegated to VenueScheduler.
const Event = require('../models/events/Event');
const TimeSlot = require('../models/events/TimeSlot');
const { EventRound } = require('../models/events/EventRound');
const P = require('../models/users/permissions');
const { NotFoundError, ForbiddenError, ValidationError, RuleViolationError } = require('../errors');

const FIRST_ROUND_NAME = 'Main';

class EventService {
  #events;
  #scheduler;

  constructor({ eventRepository, venueScheduler }) {
    this.#events = eventRepository;
    this.#scheduler = venueScheduler;
  }

  async browse(filters) {
    return this.#events.browse(filters);
  }

  // Drafts are visible only to their organizer and the Admin.
  async getForViewer(eventId, viewer = null) {
    const event = await this.#events.findById(eventId);
    if (!event || (!event.isPublic() && !(viewer && this.#canManage(viewer, event)))) {
      throw new NotFoundError('Event not found.');
    }
    return event;
  }

  async getById(eventId) {
    const event = await this.#events.findById(eventId);
    if (!event) throw new NotFoundError('Event not found.');
    return event;
  }

  // FR-EV-01: saved as DRAFT with a first round "Main" in the same venue and time.
  async createEvent(organizer, data) {
    await this.#scheduler.assertCanBook({
      venueId: data.venueId,
      slot: new TimeSlot(data.startsAt, data.endsAt),
      seats: Event.seatsNeeded(data),
      seatsLabel: Event.describeSeats(data),
    });
    const eventId = await this.#events.withTransaction(async (client) => {
      const id = await this.#events.create({ ...data, organizerId: organizer.getId() }, client);
      await this.#events.createRound(
        { eventId: id, venueId: data.venueId, name: FIRST_ROUND_NAME, startsAt: data.startsAt, endsAt: data.endsAt },
        client
      );
      return id;
    });
    return this.#events.findById(eventId);
  }

  // FR-EV-05: a round lies inside the event's window; its criteria weigh 100.
  async addRound(user, eventId, data) {
    const event = await this.getManageable(user, eventId);
    const slot = new TimeSlot(data.startsAt, data.endsAt);
    this.#assertInsideWindow(event, slot);
    if (data.criteria) this.#assertWeights(data.criteria);
    await this.#scheduler.assertCanBook({
      venueId: data.venueId,
      slot,
      seats: event.seatsNeeded(),
      seatsLabel: event.describeSeats(),
    });

    await this.#events.withTransaction(async (client) => {
      const roundId = await this.#events.createRound({ eventId, ...data }, client);
      if (data.criteria) await this.#events.replaceCriteria(roundId, data.criteria, client);
    });
    return this.#events.findById(eventId);
  }

  // The event, if `user` may change it (FR-EV-06): its organizer, or the Admin.
  async getManageable(user, eventId) {
    const event = await this.getById(eventId);
    if (!this.#canManage(user, event)) {
      throw new ForbiddenError('You can only change your own events.');
    }
    if (!event.isEditable()) {
      throw new RuleViolationError(`This event is ${event.status} and can no longer be changed.`);
    }
    return event;
  }

  #canManage(user, event) {
    return event.isOwnedBy(user) || user.can(P.EVENT_MANAGE_ANY);
  }

  #assertInsideWindow(event, slot) {
    if (!event.window.contains(slot)) {
      throw new ValidationError(`Rounds must lie inside the event's time window (${event.window.describe()}).`, {
        field: 'startsAt',
      });
    }
  }

  #assertWeights(criteria) {
    if (!EventRound.weightsAreValid(criteria)) {
      throw new RuleViolationError(
        `Criteria weights must add up to ${EventRound.WEIGHT_TOTAL}; these add up to ${EventRound.weightTotal(criteria)}.`,
        { field: 'criteria' }
      );
    }
  }
}

EventService.FIRST_ROUND_NAME = FIRST_ROUND_NAME;

module.exports = EventService;
