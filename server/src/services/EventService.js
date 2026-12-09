// Events and rounds (FR-EV-01, FR-EV-05..07, FR-EV-10). Venue booking rules
// are delegated to VenueScheduler.
const { NO_LIVE } = require('../live/LiveUpdateHub');
const NotificationService = require('./NotificationService');
const Event = require('../models/events/Event');
const TimeSlot = require('../models/events/TimeSlot');
const { EventRound } = require('../models/events/EventRound');
const P = require('../models/users/permissions');
const { NotFoundError, ForbiddenError, ValidationError, RuleViolationError, ConflictError } = require('../errors');

const FIRST_ROUND_NAME = 'Main';
// Fields that decide what a registration costs and looks like: fixed once published.
const DRAFT_ONLY_FIELDS = ['type', 'minTeamSize', 'maxTeamSize', 'fee'];
const MAX_TEAM_SIZE = 10;

class EventService {
  #events;
  #scheduler;
  #registrations;

  #live;
  #notify;

  constructor({ eventRepository, venueScheduler, registrationRepository = null, liveHub = NO_LIVE, notificationService = NotificationService.NONE }) {
    this.#live = liveHub;
    this.#notify = notificationService;
    this.#events = eventRepository;
    this.#scheduler = venueScheduler;
    this.#registrations = registrationRepository;
  }

  async browse(filters) {
    return this.#events.browse(filters);
  }

  // Organizer: own events in every status. Admin: everyone's.
  async listManaged(user) {
    return this.#events.listManaged(user.can(P.EVENT_MANAGE_ANY) ? null : user.getId());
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

  // FR-EV-06: edit details, limits or times of one's own event. Every round is
  // re-checked for clashes and capacity. A round that filled the whole old
  // window (e.g. the single "Main" round) moves with the event.
  async updateEvent(user, eventId, changes) {
    const event = await this.getManageable(user, eventId);

    if (event.status !== Event.STATUS.DRAFT) {
      const locked = DRAFT_ONLY_FIELDS.find((f) => changes[f] !== undefined);
      if (locked) {
        throw new RuleViolationError(`${locked} can only be changed while the event is a draft.`, { field: locked });
      }
    }

    if (event.status !== Event.STATUS.DRAFT && event.fee > 0 && changes.paymentDetails !== undefined && !changes.paymentDetails) {
      throw new RuleViolationError('A published paid event needs payment details, so participants know where to send the fee.', {
        field: 'paymentDetails',
      });
    }

    const limits = this.#mergedLimits(event, changes);
    if (changes.maxEntries !== undefined && changes.maxEntries < event.entriesTaken) {
      throw new RuleViolationError(
        `${event.entriesTaken} entries are already registered, so the maximum cannot go below ${event.entriesTaken}.`,
        { field: 'maxEntries' }
      );
    }
    const window = new TimeSlot(changes.startsAt ?? event.window.start, changes.endsAt ?? event.window.end);
    if (!window.isValid()) throw new ValidationError('endsAt: must be after the start time', { field: 'endsAt' });
    if (changes.startsAt && window.start.getTime() !== event.window.start.getTime() && window.start <= new Date()) {
      throw new ValidationError('startsAt: must be in the future', { field: 'startsAt' });
    }

    // Where each round will be after the change.
    const moves = event.rounds.map((round) => ({
      round,
      slot: round.slot.equals(event.window) ? window : round.slot,
    }));
    for (const { round, slot } of moves) {
      if (!window.contains(slot)) {
        throw new ValidationError(
          `Round "${round.name}" (${slot.describe()}) would fall outside the new event times. Move that round first.`,
          { field: 'startsAt' }
        );
      }
    }

    const seats = Event.seatsNeeded(limits);
    const seatsLabel = Event.describeSeats(limits);
    const timesChanged = !window.equals(event.window);
    if (timesChanged || seats !== event.seatsNeeded()) {
      const ownRounds = event.rounds.map((r) => r.id);
      for (const { round, slot } of moves) {
        await this.#scheduler.assertCanBook({ venueId: round.venue.id, slot, seats, seatsLabel, ignoreRoundIds: ownRounds });
      }
    }

    await this.#events.withTransaction(async (client) => {
      await this.#events.update(
        eventId,
        {
          ...changes,
          minTeamSize: limits.type === 'team' ? limits.minTeamSize : null,
          maxTeamSize: limits.type === 'team' ? limits.maxTeamSize : null,
          startsAt: window.start,
          endsAt: window.end,
        },
        client
      );
      for (const { round, slot } of moves) {
        if (!slot.equals(round.slot)) {
          await this.#events.updateRound(round.id, { startsAt: slot.start, endsAt: slot.end }, client);
        }
      }
    });
    const updated = await this.#events.findById(eventId);
    if (timesChanged && event.status !== Event.STATUS.DRAFT) {
      await this.#scheduleChanged(updated, `${updated.title} now runs ${window.describe()}.`); // FR-EV-06
    }
    this.#live.publish(`event:${eventId}`, 'status', { eventId });
    return updated;
  }

  // FR-EV-10: DRAFT -> PUBLISHED -> ONGOING -> COMPLETED, or CANCELLED.
  async changeStatus(user, eventId, status) {
    const event = await this.getById(eventId);
    if (!this.#canManage(user, event)) throw new ForbiddenError('You can only change your own events.');
    // Read before the cancellation cancels their registrations.
    const told = status === Event.STATUS.CANCELLED ? await this.#notify.confirmedParticipants?.(event.id) ?? [] : [];
    if (!event.canMoveTo(status)) {
      throw new RuleViolationError(`A ${event.status} event cannot be changed to ${status}.`, { field: 'status' });
    }
    if (status === Event.STATUS.PUBLISHED && event.window.start <= new Date()) {
      throw new RuleViolationError('This event has already started, so it can no longer be published.', { field: 'status' });
    }
    if (status === Event.STATUS.PUBLISHED && event.needsPaymentDetails()) {
      throw new RuleViolationError('Add payment details before publishing: participants need to know where to send the fee.', {
        field: 'paymentDetails',
      });
    }
    await this.#events.withTransaction(async (client) => {
      await this.#events.setStatus(eventId, status, client);
      // A cancelled event gives its venue slots back to other events.
      // Its registrations are cancelled too; verified payments become REFUND_PENDING (040_payments.sql).
      if (status === Event.STATUS.CANCELLED) {
        await this.#events.releaseRounds(eventId, client);
        await this.#registrations?.cancelAllForEvent(eventId, client);
      }
    });
    this.#live.publish(`event:${eventId}`, 'status', { eventId, status });
    if (told.length) {
      await this.#notify.notifyUsers(told, {
        kind: 'event_cancelled',
        title: 'Event cancelled',
        body: `${event.title} has been cancelled. Paid fees will be refunded.`,
        link: '/participant/registrations',
      });
    }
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

  // Move or rename a round; a new time or venue is re-checked (FR-EV-06).
  async updateRound(user, eventId, roundId, changes) {
    const event = await this.getManageable(user, eventId);
    const round = this.#roundOf(event, roundId);
    const slot = new TimeSlot(changes.startsAt ?? round.slot.start, changes.endsAt ?? round.slot.end);
    if (!slot.isValid()) throw new ValidationError('endsAt: must be after the start time', { field: 'endsAt' });
    this.#assertInsideWindow(event, slot);

    const venueId = changes.venueId ?? round.venue.id;
    if (venueId !== round.venue.id || !slot.equals(round.slot)) {
      await this.#scheduler.assertCanBook({
        venueId,
        slot,
        seats: event.seatsNeeded(),
        seatsLabel: event.describeSeats(),
        ignoreRoundIds: [round.id],
      });
    }
    await this.#events.updateRound(roundId, { ...changes, startsAt: slot.start, endsAt: slot.end });
    const updated = await this.#events.findById(eventId);
    if (event.status !== Event.STATUS.DRAFT && (venueId !== round.venue.id || !slot.equals(round.slot))) {
      const moved = updated.rounds.find((r) => r.id === round.id);
      await this.#scheduleChanged(updated, `${moved.name} is now ${moved.slot.describe()} in ${moved.venue.name}.`); // FR-EV-06
    }
    return updated;
  }

  async deleteRound(user, eventId, roundId) {
    const event = await this.getManageable(user, eventId);
    this.#roundOf(event, roundId);
    if (event.status !== Event.STATUS.DRAFT) {
      throw new RuleViolationError('Rounds can only be removed while the event is a draft.');
    }
    if (event.rounds.length === 1) {
      throw new RuleViolationError('An event needs at least one round.');
    }
    await this.#events.deleteRound(roundId);
    return this.#events.findById(eventId);
  }

  async #scheduleChanged(event, body) {
    this.#live.publish(`event:${event.id}`, 'schedule', { eventId: event.id });
    await this.#notify.notifyEventParticipants(event.id, { kind: 'schedule_changed', title: `Schedule changed: ${event.title}`, body, link: `/events/${event.id}` });
  }

  // Replaces a round's scoring criteria; the weights must total 100 (FR-EV-05).
  async setCriteria(user, eventId, roundId, criteria) {
    const event = await this.getManageable(user, eventId);
    const round = this.#roundOf(event, roundId);
    if (round.resultsPublished) {
      throw new RuleViolationError('Results of this round are published, so its criteria can no longer change.');
    }
    if (await this.#events.roundHasScores(round.id)) {
      throw new ConflictError('Judges have already scored this round, so its criteria can no longer change.');
    }
    this.#assertWeights(criteria);
    await this.#events.withTransaction((client) => this.#events.replaceCriteria(roundId, criteria, client));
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

  #roundOf(event, roundId) {
    const round = event.rounds.find((r) => r.id === roundId);
    if (!round) throw new NotFoundError('Round not found.');
    return round;
  }

  // Type and team sizes after a partial update, checked as a whole (FR-EV-02).
  #mergedLimits(event, changes) {
    const current = event.toPublicJSON();
    const type = changes.type ?? current.type;
    const limits = {
      type,
      maxEntries: changes.maxEntries ?? current.maxEntries,
      minTeamSize: changes.minTeamSize !== undefined ? changes.minTeamSize : current.minTeamSize,
      maxTeamSize: changes.maxTeamSize !== undefined ? changes.maxTeamSize : current.maxTeamSize,
    };
    if (type === 'team') {
      for (const field of ['minTeamSize', 'maxTeamSize']) {
        if (limits[field] === null || limits[field] === undefined) throw new ValidationError(`${field}: is required for team events`, { field });
      }
      if (limits.minTeamSize > limits.maxTeamSize || limits.maxTeamSize > MAX_TEAM_SIZE) {
        throw new ValidationError('maxTeamSize: must be at least the minimum team size and at most 10', {
          field: 'maxTeamSize',
        });
      }
    } else {
      limits.minTeamSize = null;
      limits.maxTeamSize = null;
    }
    return limits;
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
